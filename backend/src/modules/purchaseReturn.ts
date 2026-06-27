import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { ok, asyncHandler, ApiError } from "../lib/http.js";
import { nextDocNumber } from "../lib/sequence.js";
import { moveStock } from "../services/inventory.js";
import { consumeCost } from "../services/valuation.js";
import { getSettings } from "../lib/settings.js";
import { postJournal, ACC } from "../services/accounting.js";
import { audit } from "../lib/audit.js";

const router = Router();
const VAT_RATE = 0.11;

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const status = req.query.status as string | undefined;
    const rows = await prisma.purchaseReturn.findMany({
      where: { status: (status as any) || undefined },
      include: { vendor: true, items: true, debitNote: true, purchaseOrder: { select: { number: true } } },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    ok(res, rows);
  }),
);

// PO yang sudah diterima (RECEIVED) & belum diretur — sumber retur.
router.get(
  "/source",
  asyncHandler(async (_req, res) => {
    const rows = await prisma.purchaseOrder.findMany({
      where: { status: "RECEIVED" },
      include: { vendor: true, items: { include: { product: true } } },
      orderBy: { createdAt: "desc" },
    });
    ok(res, rows);
  }),
);

const createSchema = z.object({
  purchaseOrderId: z.string().min(1),
  reason: z.string().optional(),
  withTax: z.boolean().default(true),
  items: z.array(z.object({ productId: z.string().min(1), qty: z.coerce.number().positive(), price: z.coerce.number().nonnegative() })).min(1),
});

router.post(
  "/",
  asyncHandler(async (req, res) => {
    const input = createSchema.parse(req.body);
    const po = await prisma.purchaseOrder.findUnique({ where: { id: input.purchaseOrderId }, include: { items: true } });
    if (!po) throw ApiError.notFound("Purchase order tidak ditemukan");
    if (po.status !== "RECEIVED") throw ApiError.badRequest("Hanya PO yang sudah diterima bisa diretur");

    for (const it of input.items) {
      const bought = po.items.find((b) => b.productId === it.productId);
      if (!bought) throw ApiError.badRequest("Produk tidak ada pada PO asal");
      if (it.qty > Number(bought.qty) + 0.0001) throw ApiError.badRequest("Qty retur melebihi qty dibeli");
    }
    const subtotal = input.items.reduce((s, i) => s + i.qty * i.price, 0);
    const taxAmount = input.withTax ? subtotal * VAT_RATE : 0;

    const ret = await prisma.$transaction(async (tx) => {
      const number = await nextDocNumber(tx, "PRT-2026", "PRT");
      return tx.purchaseReturn.create({
        data: {
          number,
          purchaseOrderId: po.id,
          vendorId: po.vendorId,
          warehouseId: po.warehouseId,
          reason: input.reason,
          subtotal,
          taxAmount,
          total: subtotal + taxAmount,
          items: { create: input.items.map((i) => ({ productId: i.productId, qty: i.qty, price: i.price, subtotal: i.qty * i.price })) },
        },
        include: { items: true, vendor: true },
      });
    });
    await audit({ userId: req.user?.sub, action: "CREATE", entity: "PurchaseReturn", entityId: ret.id, after: ret, ip: req.ip });
    res.status(201);
    ok(res, ret);
  }),
);

/**
 * Approve: barang keluar (dikembalikan ke vendor), terbit Nota Debit, kurangi
 * outstanding tagihan (debitedAmount), dan jurnal balik pembelian:
 *   Dr Hutang Usaha (AP)        total
 *     Cr Persediaan                  subtotal
 *     Cr PPN Masukan                 taxAmount
 */
router.post(
  "/:id/approve",
  asyncHandler(async (req, res) => {
    const result = await prisma.$transaction(async (tx) => {
      const ret = await tx.purchaseReturn.findUnique({
        where: { id: req.params.id },
        include: { items: true, purchaseOrder: { include: { bill: true } } },
      });
      if (!ret) throw ApiError.notFound("Retur tidak ditemukan");
      if (ret.status !== "DRAFT") throw ApiError.badRequest(`Retur sudah ${ret.status}`);

      const method = (await getSettings()).inventoryMethod as "FIFO" | "LIFO" | "AVERAGE";
      for (const it of ret.items) {
        // Kurangi lapisan biaya (barang keluar ke vendor) → dapatkan nilai HPP utk kartu stok.
        const prod = await tx.product.findUnique({ where: { id: it.productId } });
        const outCost = await consumeCost(tx, { productId: it.productId, warehouseId: ret.warehouseId, qty: Number(it.qty), method, fallbackUnitCost: Number(prod?.costPrice ?? it.price) });
        await moveStock(tx, {
          productId: it.productId,
          warehouseId: ret.warehouseId,
          type: "OUT",
          qty: -Number(it.qty),
          refType: "PRT",
          refId: ret.id,
          note: `Retur ke vendor ${ret.number}`,
          value: -outCost,
        });
      }

      const dnNumber = await nextDocNumber(tx, "DN-2026", "DN");
      const debitNote = await tx.debitNote.create({
        data: { number: dnNumber, purchaseReturnId: ret.id, vendorId: ret.vendorId, total: ret.total },
      });

      if (ret.purchaseOrder.bill) {
        const bill = ret.purchaseOrder.bill;
        const debited = Number(bill.debitedAmount) + Number(ret.total);
        const outstanding = Number(bill.total) - Number(bill.paidAmount) - debited;
        await tx.bill.update({ where: { id: bill.id }, data: { debitedAmount: debited, status: outstanding <= 0.001 ? "PAID" : bill.status } });
      }

      const lines = [{ accountCode: ACC.AP, debit: Number(ret.total) }, { accountCode: ACC.INVENTORY, credit: Number(ret.subtotal) }];
      if (Number(ret.taxAmount) > 0) lines.push({ accountCode: ACC.VAT_IN, credit: Number(ret.taxAmount) });
      await postJournal(tx, { memo: `Retur pembelian ${ret.number}`, refType: "PRT", refId: ret.id, lines });

      return tx.purchaseReturn.update({ where: { id: ret.id }, data: { status: "APPROVED" }, include: { debitNote: true, vendor: true, items: true } });
    });
    await audit({ userId: req.user?.sub, action: "APPROVE", entity: "PurchaseReturn", entityId: result.id, after: result, ip: req.ip });
    ok(res, result);
  }),
);

router.post(
  "/:id/reject",
  asyncHandler(async (req, res) => {
    const ret = await prisma.purchaseReturn.findUnique({ where: { id: req.params.id } });
    if (!ret) throw ApiError.notFound("Retur tidak ditemukan");
    if (ret.status !== "DRAFT") throw ApiError.badRequest("Hanya draft yang bisa ditolak");
    const updated = await prisma.purchaseReturn.update({ where: { id: ret.id }, data: { status: "REJECTED" } });
    await audit({ userId: req.user?.sub, action: "REJECT", entity: "PurchaseReturn", entityId: ret.id, ip: req.ip });
    ok(res, updated);
  }),
);

export default router;
