import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { ok, asyncHandler, ApiError } from "../lib/http.js";
import { nextDocNumber } from "../lib/sequence.js";
import { moveStock } from "../services/inventory.js";
import { addCostLayer } from "../services/valuation.js";
import { postJournal, ACC } from "../services/accounting.js";
import { factorToBase } from "../lib/uom.js";
import { audit } from "../lib/audit.js";

const router = Router();
const VAT_RATE = 0.11;

const itemSchema = z.object({
  productId: z.string().min(1),
  qty: z.coerce.number().positive(), // qty dalam satuan `uomId` (default: satuan dasar)
  uomId: z.string().optional(),      // kemasan: karton/box/botol/dst
  price: z.coerce.number().nonnegative(), // harga per SATUAN DASAR
});
const createSchema = z.object({
  salesOrderId: z.string().min(1),
  reason: z.string().optional(),
  withTax: z.boolean().default(true),
  items: z.array(itemSchema).min(1),
});

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const status = req.query.status as string | undefined;
    const rows = await prisma.salesReturn.findMany({
      where: { status: (status as any) || undefined },
      include: { customer: true, items: true, creditNote: true, salesOrder: { select: { number: true } } },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    ok(res, rows);
  }),
);

router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const row = await prisma.salesReturn.findUnique({
      where: { id: req.params.id },
      include: { customer: true, items: { include: { product: true } }, creditNote: true, salesOrder: true },
    });
    if (!row) throw ApiError.notFound("Retur tidak ditemukan");
    ok(res, row);
  }),
);

/** Create a return draft against an INVOICED sales order. */
router.post(
  "/",
  asyncHandler(async (req, res) => {
    const input = createSchema.parse(req.body);
    const so = await prisma.salesOrder.findUnique({
      where: { id: input.salesOrderId },
      include: { items: true },
    });
    if (!so) throw ApiError.notFound("Sales order tidak ditemukan");
    if (so.status !== "INVOICED") throw ApiError.badRequest("Hanya order yang sudah difaktur bisa diretur");

    // Konversi tiap item ke SATUAN DASAR (Karton/Box/Botol → satuan), lalu nilai = qtyBase × harga/satuan dasar.
    const lines: { productId: string; qty: number; price: number; subtotal: number }[] = [];
    for (const it of input.items) {
      const sold = so.items.find((s) => s.productId === it.productId);
      if (!sold) throw ApiError.badRequest("Produk tidak ada pada order asal");
      const factor = await factorToBase(prisma, it.productId, it.uomId);
      const qtyBase = it.qty * factor;
      if (qtyBase > Number(sold.qty) + 0.0001) {
        throw ApiError.badRequest(`Qty retur (${qtyBase} satuan) melebihi qty terjual (${Number(sold.qty)} satuan)`);
      }
      lines.push({ productId: it.productId, qty: qtyBase, price: it.price, subtotal: qtyBase * it.price });
    }

    const subtotal = lines.reduce((s, i) => s + i.subtotal, 0);
    const taxAmount = input.withTax ? subtotal * VAT_RATE : 0;

    const ret = await prisma.$transaction(async (tx) => {
      const number = await nextDocNumber(tx, "RMA-2026", "RMA");
      return tx.salesReturn.create({
        data: {
          number,
          salesOrderId: so.id,
          customerId: so.customerId,
          warehouseId: so.warehouseId,
          reason: input.reason,
          subtotal,
          taxAmount,
          total: subtotal + taxAmount,
          items: { create: lines },
        },
        include: { items: true, customer: true },
      });
    });
    await audit({ userId: req.user?.sub, action: "CREATE", entity: "SalesReturn", entityId: ret.id, after: ret, ip: req.ip });
    res.status(201);
    ok(res, ret);
  }),
);

/**
 * Approve a return: QC pass → restock, issue credit note, reduce the invoice's
 * outstanding (creditedAmount), and post the reversing journal:
 *   Dr Retur Penjualan (contra-revenue)   subtotal
 *   Dr PPN Keluaran                        taxAmount
 *     Cr Piutang Usaha (AR)                     total
 *   Dr Persediaan                          cogs
 *     Cr HPP                                    cogs
 */
router.post(
  "/:id/approve",
  asyncHandler(async (req, res) => {
    const result = await prisma.$transaction(async (tx) => {
      const ret = await tx.salesReturn.findUnique({
        where: { id: req.params.id },
        include: { items: { include: { product: true } }, salesOrder: { include: { invoice: true } } },
      });
      if (!ret) throw ApiError.notFound("Retur tidak ditemukan");
      if (ret.status !== "DRAFT") throw ApiError.badRequest(`Retur sudah ${ret.status}`);

      let cogs = 0;
      for (const it of ret.items) {
        const unitCost = Number(it.product.costPrice);
        const lineVal = Number(it.qty) * unitCost;
        await moveStock(tx, {
          productId: it.productId,
          warehouseId: ret.warehouseId,
          type: "IN",
          qty: Number(it.qty),
          refType: "RMA",
          refId: ret.id,
          note: `Retur ${ret.number}`,
          value: lineVal,
        });
        // Barang kembali → buat lapisan biaya baru senilai harga pokok berjalan.
        await addCostLayer(tx, { productId: it.productId, warehouseId: ret.warehouseId, qty: Number(it.qty), unitCost, refType: "RMA", refId: ret.id });
        cogs += lineVal;
      }

      const cnNumber = await nextDocNumber(tx, "CN-2026", "CN");
      const creditNote = await tx.creditNote.create({
        data: { number: cnNumber, salesReturnId: ret.id, customerId: ret.customerId, total: ret.total },
      });

      // Reduce outstanding on the original invoice.
      if (ret.salesOrder.invoice) {
        const inv = ret.salesOrder.invoice;
        const credited = Number(inv.creditedAmount) + Number(ret.total);
        const outstanding = Number(inv.total) - Number(inv.paidAmount) - credited;
        await tx.invoice.update({
          where: { id: inv.id },
          data: { creditedAmount: credited, status: outstanding <= 0.001 ? "PAID" : inv.status },
        });
      }

      const lines = [
        { accountCode: ACC.SALES_RETURN, debit: Number(ret.subtotal) },
        { accountCode: ACC.AR, credit: Number(ret.total) },
      ];
      if (Number(ret.taxAmount) > 0) lines.push({ accountCode: ACC.VAT_OUT, debit: Number(ret.taxAmount) });
      if (cogs > 0) {
        lines.push({ accountCode: ACC.INVENTORY, debit: cogs });
        lines.push({ accountCode: ACC.COGS, credit: cogs });
      }
      await postJournal(tx, { memo: `Retur penjualan ${ret.number}`, refType: "RMA", refId: ret.id, lines });

      return tx.salesReturn.update({
        where: { id: ret.id },
        data: { status: "APPROVED" },
        include: { creditNote: true, customer: true, items: true },
      });
    });
    await audit({ userId: req.user?.sub, action: "APPROVE", entity: "SalesReturn", entityId: result.id, after: result, ip: req.ip });
    ok(res, result);
  }),
);

router.post(
  "/:id/reject",
  asyncHandler(async (req, res) => {
    const ret = await prisma.salesReturn.findUnique({ where: { id: req.params.id } });
    if (!ret) throw ApiError.notFound("Retur tidak ditemukan");
    if (ret.status !== "DRAFT") throw ApiError.badRequest("Hanya draft yang bisa ditolak");
    const updated = await prisma.salesReturn.update({ where: { id: ret.id }, data: { status: "REJECTED" } });
    await audit({ userId: req.user?.sub, action: "REJECT", entity: "SalesReturn", entityId: ret.id, ip: req.ip });
    ok(res, updated);
  }),
);

export default router;
