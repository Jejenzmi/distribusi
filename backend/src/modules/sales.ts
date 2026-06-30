import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { ok, asyncHandler, ApiError } from "../lib/http.js";
import { nextDocNumber } from "../lib/sequence.js";
import { moveStock } from "../services/inventory.js";
import { postJournal, ACC } from "../services/accounting.js";
import { creditCheck } from "../services/risk.js";
import { awardPoints } from "../services/loyalty.js";
import { factorToBase } from "../lib/uom.js";
import { notify } from "../services/notify.js";
import { getPpnRate, getSettings } from "../lib/settings.js";
import { consumeCost } from "../services/valuation.js";
import { resolvePrice } from "../services/pricing.js";
import { computeBonuses } from "../services/promo.js";
import { branchWarehouseIds, assertBranchWarehouse } from "../lib/scope.js";
import { audit } from "../lib/audit.js";

const router = Router();

// Resolusi harga (price-list per channel + tier qty). Dipakai form order web & mobile.
router.get(
  "/price",
  asyncHandler(async (req, res) => {
    const productId = String(req.query.productId ?? "");
    const qty = Number(req.query.qty ?? 1) || 1;
    if (!productId) throw ApiError.badRequest("productId wajib");
    let channel: string | null = (req.query.channel as string) || null;
    if (!channel && req.query.customerId) {
      const c = await prisma.customer.findUnique({ where: { id: String(req.query.customerId) }, select: { channel: true } });
      channel = c?.channel ?? null;
    }
    ok(res, await resolvePrice(productId, channel, qty));
  }),
);

// Preview bonus promo untuk satu baris (hint di form order).
router.get(
  "/promo-check",
  asyncHandler(async (req, res) => {
    const productId = String(req.query.productId ?? "");
    const qty = Number(req.query.qty ?? 0) || 0;
    if (!productId || qty <= 0) return ok(res, []);
    let channel: string | null = (req.query.channel as string) || null;
    if (!channel && req.query.customerId) {
      const c = await prisma.customer.findUnique({ where: { id: String(req.query.customerId) }, select: { channel: true } });
      channel = c?.channel ?? null;
    }
    ok(res, await computeBonuses([{ productId, qty }], channel));
  }),
);

const itemSchema = z.object({
  productId: z.string().min(1),
  qty: z.coerce.number().positive(), // dalam satuan `uomId` (default: satuan dasar)
  uomId: z.string().optional(),
  price: z.coerce.number().nonnegative(), // per satuan dasar
});
const createSchema = z.object({
  customerId: z.string().min(1),
  warehouseId: z.string().min(1),
  salesmanId: z.string().optional(),
  note: z.string().optional(),
  withTax: z.boolean().default(true),
  discount: z.coerce.number().nonnegative().default(0),
  items: z.array(itemSchema).min(1),
});

router.get(
  "/orders",
  asyncHandler(async (req, res) => {
    const status = req.query.status as string | undefined;
    const ownSalesman = req.user?.role === "salesman" ? (req.user.salesmanId ?? "__none__") : undefined;
    // Isolasi cabang: non-admin ber-branchId hanya lihat order di gudang cabangnya.
    const bIds = await branchWarehouseIds(req);
    const rows = await prisma.salesOrder.findMany({
      where: { status: (status as any) || undefined, salesmanId: ownSalesman, warehouseId: bIds ? { in: bIds } : undefined },
      include: { customer: true, items: true, invoice: true },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    ok(res, rows);
  }),
);

router.get(
  "/orders/:id",
  asyncHandler(async (req, res) => {
    const row = await prisma.salesOrder.findUnique({
      where: { id: req.params.id },
      include: { customer: true, items: { include: { product: true } }, invoice: true },
    });
    if (!row) throw ApiError.notFound("Sales order not found");
    ok(res, row);
  }),
);

router.post(
  "/orders",
  asyncHandler(async (req, res) => {
    const input = createSchema.parse(req.body);
    await assertBranchWarehouse(req, input.warehouseId);
    const products = await prisma.product.findMany({ where: { id: { in: input.items.map((i) => i.productId) } } });
    if (products.length !== new Set(input.items.map((i) => i.productId)).size) {
      throw ApiError.badRequest("Produk tidak valid");
    }
    const cust = await prisma.customer.findUnique({ where: { id: input.customerId }, select: { channel: true } });
    // Penegakan price-list: hanya user ber-izin sales.price.override (admin/manajer) boleh harga manual.
    const canOverride = req.user?.role === "admin" || (req.user?.permissions ?? []).includes("sales.price.override");
    // Konversi tiap item ke satuan dasar (qty × faktor kemasan) + tetapkan harga resmi bila tak boleh override.
    const lines: any[] = [];
    for (const i of input.items) {
      const qtyBase = i.qty * (await factorToBase(prisma, i.productId, i.uomId));
      const price = canOverride ? i.price : (await resolvePrice(i.productId, cust?.channel ?? null, qtyBase)).price;
      lines.push({ productId: i.productId, qty: qtyBase, price, subtotal: qtyBase * price });
    }
    // Promo bonus barang: tambahkan baris bonus (harga 0) sesuai promo aktif & channel outlet.
    const bonuses = await computeBonuses(lines.map((l) => ({ productId: l.productId, qty: l.qty })), cust?.channel ?? null);
    for (const b of bonuses) lines.push({ productId: b.productId, qty: b.qty, price: 0, subtotal: 0 });
    const subtotal = lines.reduce((s, i) => s + i.subtotal, 0);
    const discount = Math.min(input.discount, subtotal); // diskon tak melebihi subtotal
    const taxableBase = subtotal - discount; // DPP setelah diskon
    const taxAmount = input.withTax ? taxableBase * (await getPpnRate()) : 0;

    const order = await prisma.$transaction(async (tx) => {
      const number = await nextDocNumber(tx, "SO-2026", "SO");
      return tx.salesOrder.create({
        data: {
          number,
          customerId: input.customerId,
          salesmanId: input.salesmanId,
          warehouseId: input.warehouseId,
          note: input.note,
          subtotal,
          discount,
          taxAmount,
          total: taxableBase + taxAmount,
          items: { create: lines },
        },
        include: { items: true, customer: true },
      });
    });
    await audit({ userId: req.user?.sub, action: "CREATE", entity: "SalesOrder", entityId: order.id, after: order, ip: req.ip });
    res.status(201);
    ok(res, order);
  }),
);

/**
 * Confirm a sales order: deduct stock, create the AR invoice, and post the journal:
 *   Dr Piutang Usaha (AR)      total
 *     Cr Pendapatan Penjualan        subtotal
 *     Cr PPN Keluaran                taxAmount
 *   Dr HPP (COGS)              cost
 *     Cr Persediaan                  cost
 */
router.post(
  "/orders/:id/confirm",
  asyncHandler(async (req, res) => {
    const result = await prisma.$transaction(async (tx) => {
      const order = await tx.salesOrder.findUnique({
        where: { id: req.params.id },
        include: { items: { include: { product: true } }, customer: true },
      });
      if (!order) throw ApiError.notFound("Sales order not found");
      if (order.status !== "DRAFT") throw ApiError.badRequest(`Order sudah ${order.status}`);

      // Manajemen Risiko: tolak konfirmasi bila piutang berjalan + order ini melewati limit kredit.
      const credit = await creditCheck(tx, order.customerId, Number(order.total));
      if (!credit.ok) {
        throw ApiError.badRequest(
          `Melebihi limit kredit pelanggan. Limit Rp ${credit.creditLimit.toLocaleString("id-ID")}, ` +
            `piutang berjalan Rp ${credit.outstanding.toLocaleString("id-ID")}, ` +
            `sisa limit Rp ${credit.available.toLocaleString("id-ID")}.`,
        );
      }

      const method = (await getSettings()).inventoryMethod as "FIFO" | "LIFO" | "AVERAGE";
      let cogs = 0;
      for (const it of order.items) {
        // HPP per metode (FIFO/LIFO/AVERAGE) dari lapisan biaya — hitung dulu utk dicatat di kartu stok.
        const lineCogs = await consumeCost(tx, {
          productId: it.productId,
          warehouseId: order.warehouseId,
          qty: Number(it.qty),
          method,
          fallbackUnitCost: Number(it.product.costPrice),
          fefo: it.product.trackExpiry, // produk ber-kadaluarsa → FEFO + blokir expired
        });
        cogs += lineCogs;
        await moveStock(tx, {
          productId: it.productId,
          warehouseId: order.warehouseId,
          type: "OUT",
          qty: -Number(it.qty),
          refType: "SO",
          refId: order.id,
          note: `Penjualan ${order.number}`,
          value: -lineCogs,
        });
      }

      const invNumber = await nextDocNumber(tx, "INV-2026", "INV");
      const invoice = await tx.invoice.create({
        data: {
          number: invNumber,
          salesOrderId: order.id,
          customerId: order.customerId,
          total: order.total,
          dueDate: new Date(Date.now() + (order.customer.paymentTermDays ?? 30) * 86400000),
        },
      });

      const lines = [
        { accountCode: ACC.AR, debit: Number(order.total) },
        { accountCode: ACC.SALES_REVENUE, credit: Number(order.subtotal) - Number(order.discount) },
      ];
      if (Number(order.taxAmount) > 0) lines.push({ accountCode: ACC.VAT_OUT, credit: Number(order.taxAmount) });
      if (cogs > 0) {
        lines.push({ accountCode: ACC.COGS, debit: cogs });
        lines.push({ accountCode: ACC.INVENTORY, credit: cogs });
      }
      await postJournal(tx, { memo: `Penjualan ${order.number}`, refType: "SO", refId: order.id, lines });

      // Loyalty: poin otomatis dari nilai penjualan.
      await awardPoints(tx, order.customerId, Number(order.total), `Penjualan ${order.number}`);

      const updated = await tx.salesOrder.update({
        where: { id: order.id },
        data: { status: "INVOICED" },
        include: { invoice: true, customer: true, items: true },
      });
      return updated;
    });
    await audit({ userId: req.user?.sub, action: "CONFIRM", entity: "SalesOrder", entityId: result.id, after: result, ip: req.ip });
    const msg = `${result.number} • ${result.customer.name} • Rp ${Number(result.total).toLocaleString("id-ID")}`;
    await notify({ type: "SALES", title: "Penjualan dikonfirmasi", message: msg, link: "/sales" }); // broadcast admin/staff
    if (result.salesmanId) {
      const smUser = await prisma.user.findUnique({ where: { salesmanId: result.salesmanId } });
      if (smUser) await notify({ userId: smUser.id, type: "SALES", title: "Order Anda dikonfirmasi 🎉", message: msg, link: "/sales" });
    }
    ok(res, result);
  }),
);

router.post(
  "/orders/:id/cancel",
  asyncHandler(async (req, res) => {
    const order = await prisma.salesOrder.findUnique({ where: { id: req.params.id } });
    if (!order) throw ApiError.notFound("Sales order not found");
    if (order.status !== "DRAFT") throw ApiError.badRequest("Hanya draft yang bisa dibatalkan");
    const updated = await prisma.salesOrder.update({ where: { id: order.id }, data: { status: "CANCELLED" } });
    await audit({ userId: req.user?.sub, action: "CANCEL", entity: "SalesOrder", entityId: order.id, ip: req.ip });
    ok(res, updated);
  }),
);

export default router;
