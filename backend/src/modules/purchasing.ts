import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { ok, asyncHandler, ApiError } from "../lib/http.js";
import { branchWarehouseIds, assertBranchWarehouse } from "../lib/scope.js";
import { nextDocNumber } from "../lib/sequence.js";
import { moveStock } from "../services/inventory.js";
import { postJournal, ACC } from "../services/accounting.js";
import { factorToBase } from "../lib/uom.js";
import { notify } from "../services/notify.js";
import { getPpnRate } from "../lib/settings.js";
import { addCostLayer } from "../services/valuation.js";
import { audit } from "../lib/audit.js";

const router = Router();

const itemSchema = z.object({
  productId: z.string().min(1),
  qty: z.coerce.number().positive(), // dalam satuan `uomId` (default: satuan dasar)
  uomId: z.string().optional(),
  price: z.coerce.number().nonnegative(), // per satuan dasar
  batchNo: z.string().optional(), // no batch/lot (produk ber-kadaluarsa)
  expiryDate: z.coerce.date().optional(), // tgl kadaluarsa
});
const createSchema = z.object({
  vendorId: z.string().min(1),
  warehouseId: z.string().min(1),
  note: z.string().optional(),
  withTax: z.boolean().default(true),
  items: z.array(itemSchema).min(1),
});

router.get(
  "/orders",
  asyncHandler(async (req, res) => {
    const status = req.query.status as string | undefined;
    const bIds = await branchWarehouseIds(req);
    const rows = await prisma.purchaseOrder.findMany({
      where: { status: (status as any) || undefined, warehouseId: bIds ? { in: bIds } : undefined },
      include: { vendor: true, items: true, bill: true },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    ok(res, rows);
  }),
);

router.get(
  "/orders/:id",
  asyncHandler(async (req, res) => {
    const row = await prisma.purchaseOrder.findUnique({
      where: { id: req.params.id },
      include: { vendor: true, items: { include: { product: true } }, bill: true },
    });
    if (!row) throw ApiError.notFound("Purchase order not found");
    ok(res, row);
  }),
);

router.post(
  "/orders",
  asyncHandler(async (req, res) => {
    const input = createSchema.parse(req.body);
    await assertBranchWarehouse(req, input.warehouseId);
    const lines: any[] = [];
    for (const i of input.items) {
      const qtyBase = i.qty * (await factorToBase(prisma, i.productId, i.uomId));
      lines.push({ productId: i.productId, qty: qtyBase, price: i.price, subtotal: qtyBase * i.price, batchNo: i.batchNo ?? null, expiryDate: i.expiryDate ?? null });
    }
    const subtotal = lines.reduce((s, i) => s + i.subtotal, 0);
    const taxAmount = input.withTax ? subtotal * (await getPpnRate()) : 0;

    const order = await prisma.$transaction(async (tx) => {
      const number = await nextDocNumber(tx, "PO-2026", "PO");
      return tx.purchaseOrder.create({
        data: {
          number,
          vendorId: input.vendorId,
          warehouseId: input.warehouseId,
          note: input.note,
          subtotal,
          taxAmount,
          total: subtotal + taxAmount,
          items: { create: lines },
        },
        include: { items: true, vendor: true },
      });
    });
    await audit({ userId: req.user?.sub, action: "CREATE", entity: "PurchaseOrder", entityId: order.id, after: order, ip: req.ip });
    res.status(201);
    ok(res, order);
  }),
);

/**
 * Receive a PO (goods receipt): add stock, create the AP bill, post journal:
 *   Dr Persediaan       subtotal
 *   Dr PPN Masukan      taxAmount
 *     Cr Hutang Usaha          total
 * Also updates product costPrice to the latest purchase price (moving cost).
 */
router.post(
  "/orders/:id/receive",
  asyncHandler(async (req, res) => {
    const result = await prisma.$transaction(async (tx) => {
      const order = await tx.purchaseOrder.findUnique({
        where: { id: req.params.id },
        include: { items: true, vendor: true },
      });
      if (!order) throw ApiError.notFound("Purchase order not found");
      if (order.status !== "DRAFT") throw ApiError.badRequest(`Order sudah ${order.status}`);

      for (const it of order.items) {
        const qty = Number(it.qty);
        // 1) Lapisan biaya untuk FIFO/LIFO: catat qty pada harga beli ini.
        await addCostLayer(tx, { productId: it.productId, warehouseId: order.warehouseId, qty, unitCost: Number(it.price), refType: "PO", refId: order.id, batchNo: it.batchNo, expiryDate: it.expiryDate });
        // 2) costPrice = rata-rata bergerak (sumber nilai utk metode AVERAGE & tampilan BI).
        const agg = await tx.stockBalance.aggregate({ _sum: { qty: true }, where: { productId: it.productId } });
        const oldQty = Number(agg._sum.qty ?? 0);
        const prod = await tx.product.findUnique({ where: { id: it.productId } });
        const oldCost = Number(prod?.costPrice ?? 0);
        const avgCost = oldQty + qty > 0 ? (oldQty * oldCost + qty * Number(it.price)) / (oldQty + qty) : Number(it.price);
        await moveStock(tx, {
          productId: it.productId,
          warehouseId: order.warehouseId,
          type: "IN",
          qty,
          refType: "PO",
          refId: order.id,
          note: `Penerimaan ${order.number}`,
          value: qty * Number(it.price),
        });
        await tx.product.update({ where: { id: it.productId }, data: { costPrice: avgCost } });
      }

      const billNumber = await nextDocNumber(tx, "BILL-2026", "BILL");
      const bill = await tx.bill.create({
        data: {
          number: billNumber,
          purchaseOrderId: order.id,
          vendorId: order.vendorId,
          total: order.total,
          dueDate: new Date(Date.now() + (order.vendor.paymentTermDays ?? 30) * 86400000),
        },
      });

      const lines: any[] = [{ accountCode: ACC.INVENTORY, debit: Number(order.subtotal) }];
      if (Number(order.taxAmount) > 0) lines.push({ accountCode: ACC.VAT_IN, debit: Number(order.taxAmount) });
      lines.push({ accountCode: ACC.AP, credit: Number(order.total) });
      await postJournal(tx, { memo: `Pembelian ${order.number}`, refType: "PO", refId: order.id, lines });

      return tx.purchaseOrder.update({
        where: { id: order.id },
        data: { status: "RECEIVED" },
        include: { bill: true, vendor: true, items: true },
      });
    });
    await audit({ userId: req.user?.sub, action: "RECEIVE", entity: "PurchaseOrder", entityId: result.id, after: result, ip: req.ip });
    await notify({ type: "PURCHASE", title: "Barang diterima", message: `${result.number} • ${result.vendor.name} • tagihan ${result.bill?.number ?? "-"}`, link: "/purchasing" });
    ok(res, result);
  }),
);

export default router;
