import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { ok, asyncHandler, ApiError } from "../lib/http.js";
import { generateNsfp, buildCoretaxXml, digits } from "../services/tax.js";
import { getSettings } from "../lib/settings.js";
import { audit } from "../lib/audit.js";

const router = Router();

/** Month range [start, end) for a YYYY-MM period (defaults to all-time if absent). */
function periodRange(period?: string): { gte?: Date; lt?: Date } {
  if (!period) return {};
  const [y, m] = period.split("-").map(Number);
  if (!y || !m) return {};
  return { gte: new Date(y, m - 1, 1), lt: new Date(y, m, 1) };
}

// ── List faktur pajak (filter by direction + period) ──
router.get(
  "/invoices",
  asyncHandler(async (req, res) => {
    const direction = req.query.direction as "OUTPUT" | "INPUT" | undefined;
    const range = periodRange(req.query.period as string);
    const rows = await prisma.taxInvoice.findMany({
      where: { direction: direction || undefined, date: range.gte ? { gte: range.gte, lt: range.lt } : undefined },
      orderBy: { date: "desc" },
      take: 200,
    });
    ok(res, rows);
  }),
);

// ── Sales invoices that still need an output faktur pajak ──
router.get(
  "/pending-output",
  asyncHandler(async (_req, res) => {
    const rows = await prisma.invoice.findMany({
      where: { taxInvoice: null },
      include: { customer: true, salesOrder: { select: { subtotal: true, taxAmount: true } } },
      orderBy: { createdAt: "desc" },
    });
    ok(res, rows.filter((r) => Number(r.salesOrder.taxAmount) > 0));
  }),
);

// ── Purchase bills that still need an input faktur pajak ──
router.get(
  "/pending-input",
  asyncHandler(async (_req, res) => {
    const rows = await prisma.bill.findMany({
      where: { taxInvoice: null },
      include: { vendor: true, purchaseOrder: { select: { subtotal: true, taxAmount: true } } },
      orderBy: { createdAt: "desc" },
    });
    ok(res, rows.filter((r) => Number(r.purchaseOrder.taxAmount) > 0));
  }),
);

// ── Issue OUTPUT faktur pajak (e-Faktur) from a sales invoice ──
router.post(
  "/issue-output",
  asyncHandler(async (req, res) => {
    const invoiceId = z.object({ invoiceId: z.string().min(1) }).parse(req.body).invoiceId;
    const result = await prisma.$transaction(async (tx) => {
      const inv = await tx.invoice.findUnique({
        where: { id: invoiceId },
        include: { customer: true, salesOrder: true, taxInvoice: true },
      });
      if (!inv) throw ApiError.notFound("Faktur tidak ditemukan");
      if (inv.taxInvoice) throw ApiError.badRequest("Faktur pajak sudah diterbitkan");
      if (Number(inv.salesOrder.taxAmount) <= 0) throw ApiError.badRequest("Transaksi tidak kena PPN");

      const nsfp = await generateNsfp(tx, 26, "04");
      return tx.taxInvoice.create({
        data: {
          nsfp,
          direction: "OUTPUT",
          invoiceId: inv.id,
          partnerName: inv.customer.name,
          partnerNpwp: inv.customer.npwp ?? "000000000000000",
          dpp: inv.salesOrder.subtotal,
          ppn: inv.salesOrder.taxAmount,
        },
      });
    });
    await audit({ userId: req.user?.sub, action: "ISSUE_EFAKTUR", entity: "TaxInvoice", entityId: result.id, after: result, ip: req.ip });
    res.status(201);
    ok(res, result);
  }),
);

// ── Record INPUT faktur pajak from a purchase bill (vendor-issued number) ──
const inputSchema = z.object({ billId: z.string().min(1), nsfp: z.string().min(1) });
router.post(
  "/record-input",
  asyncHandler(async (req, res) => {
    const input = inputSchema.parse(req.body);
    const result = await prisma.$transaction(async (tx) => {
      const bill = await tx.bill.findUnique({
        where: { id: input.billId },
        include: { vendor: true, purchaseOrder: true, taxInvoice: true },
      });
      if (!bill) throw ApiError.notFound("Tagihan tidak ditemukan");
      if (bill.taxInvoice) throw ApiError.badRequest("Faktur pajak masukan sudah dicatat");
      if (Number(bill.purchaseOrder.taxAmount) <= 0) throw ApiError.badRequest("Transaksi tidak kena PPN");

      return tx.taxInvoice.create({
        data: {
          nsfp: input.nsfp,
          direction: "INPUT",
          billId: bill.id,
          partnerName: bill.vendor.name,
          partnerNpwp: bill.vendor.npwp ?? "000000000000000",
          dpp: bill.purchaseOrder.subtotal,
          ppn: bill.purchaseOrder.taxAmount,
        },
      });
    });
    await audit({ userId: req.user?.sub, action: "RECORD_EFAKTUR_IN", entity: "TaxInvoice", entityId: result.id, after: result, ip: req.ip });
    res.status(201);
    ok(res, result);
  }),
);

// ── SPT Masa PPN summary for a period ──
router.get(
  "/summary",
  asyncHandler(async (req, res) => {
    const range = periodRange(req.query.period as string);
    const where = range.gte ? { date: { gte: range.gte, lt: range.lt } } : {};
    const rows = await prisma.taxInvoice.findMany({ where });
    const output = rows.filter((r) => r.direction === "OUTPUT");
    const input = rows.filter((r) => r.direction === "INPUT");
    const ppnKeluaran = output.reduce((s, r) => s + Number(r.ppn), 0);
    const ppnMasukan = input.reduce((s, r) => s + Number(r.ppn), 0);
    ok(res, {
      period: req.query.period ?? "all",
      ppnKeluaran,
      ppnMasukan,
      kurangBayar: ppnKeluaran - ppnMasukan, // >0 = setor, <0 = lebih bayar/kompensasi
      countOutput: output.length,
      countInput: input.length,
      dppKeluaran: output.reduce((s, r) => s + Number(r.dpp), 0),
      dppMasukan: input.reduce((s, r) => s + Number(r.dpp), 0),
    });
  }),
);

// ── Export Coretax bulk XML (output faktur for a period) ──
router.get(
  "/coretax.xml",
  asyncHandler(async (req, res) => {
    const range = periodRange(req.query.period as string);
    const company = await getSettings();
    if (!company.npwp) throw ApiError.badRequest("NPWP perusahaan belum diatur di menu Pengaturan");

    const taxInvoices = await prisma.taxInvoice.findMany({
      where: { direction: "OUTPUT", date: range.gte ? { gte: range.gte, lt: range.lt } : undefined },
      include: {
        invoice: {
          include: {
            customer: true,
            salesOrder: { include: { items: { include: { product: { include: { uom: true } } } } } },
          },
        },
      },
      orderBy: { date: "asc" },
    });
    if (taxInvoices.length === 0) throw ApiError.badRequest("Tidak ada faktur keluaran pada periode ini");

    const sellerTin = digits(company.npwp).padStart(16, "0").slice(-16);
    const sellerIdtku = sellerTin + "000000";

    const xml = buildCoretaxXml(
      { tin: sellerTin },
      taxInvoices.map((t) => {
        const cust = t.invoice?.customer;
        const dpp = Number(t.dpp);
        const ppn = Number(t.ppn);
        const rate = dpp > 0 ? Math.round((ppn / dpp) * 100) : 11; // tarif PPN aktual faktur ini
        const rawBuyer = digits(cust?.npwp ?? t.partnerNpwp);
        const buyerTin = rawBuyer ? rawBuyer.padStart(16, "0").slice(-16) : "0000000000000000";
        return {
          date: t.date,
          trxCode: "04", // DPP standar; bisa diatur per pelanggan bila perlu
          refDesc: t.nsfp,
          sellerIdtku,
          buyerTin,
          buyerName: t.partnerName,
          buyerAddress: cust?.address ?? null,
          buyerEmail: cust?.email ?? null,
          buyerIdtku: buyerTin + "000000",
          lines: (t.invoice?.salesOrder.items ?? []).map((it) => {
            const taxBase = Number(it.subtotal);
            return {
              opt: "A" as const,
              name: it.product.name,
              unit: "UM.0001", // kode satuan Coretax (default Buah/Pcs)
              price: Number(it.price),
              qty: Number(it.qty),
              discount: 0,
              taxBase,
              vatRate: rate,
              vat: Math.round((taxBase * rate) / 100),
            };
          }),
        };
      }),
    );

    const fname = `coretax-${req.query.period ?? "all"}.xml`;
    res.setHeader("Content-Type", "application/xml");
    res.setHeader("Content-Disposition", `attachment; filename="${fname}"`);
    res.send(xml);
  }),
);

export default router;
