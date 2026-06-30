import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { ok, asyncHandler, ApiError } from "../lib/http.js";
import { nextDocNumber } from "../lib/sequence.js";
import { moveStock } from "../services/inventory.js";
import { addCostLayer, consumeCost } from "../services/valuation.js";
import { getSettings } from "../lib/settings.js";
import { postJournal, ACC } from "../services/accounting.js";
import { factorToBase } from "../lib/uom.js";
import { notify } from "../services/notify.js";
import { audit } from "../lib/audit.js";

const router = Router();

const include = {
  fromWarehouse: { include: { branch: true } },
  toWarehouse: { include: { branch: true } },
  items: { include: { product: true } },
};

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const status = req.query.status as string | undefined;
    const rows = await prisma.stockTransfer.findMany({
      where: { status: (status as any) || undefined },
      include,
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    ok(res, rows);
  }),
);

router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const row = await prisma.stockTransfer.findUnique({ where: { id: req.params.id }, include });
    if (!row) throw ApiError.notFound("Transfer tidak ditemukan");
    ok(res, row);
  }),
);

/**
 * Permintaan barang dari cabang ke pusat (atau antar-gudang).
 * fromWarehouse = sumber (pusat), toWarehouse = tujuan (cabang).
 * Cost di-snapshot dari costPrice produk saat pengajuan.
 */
const createSchema = z.object({
  fromWarehouseId: z.string().min(1),
  toWarehouseId: z.string().min(1),
  note: z.string().optional(),
  items: z.array(z.object({ productId: z.string().min(1), qty: z.coerce.number().positive(), uomId: z.string().optional() })).min(1),
});

router.post(
  "/",
  asyncHandler(async (req, res) => {
    const input = createSchema.parse(req.body);
    if (input.fromWarehouseId === input.toWarehouseId) throw ApiError.badRequest("Gudang asal & tujuan tidak boleh sama");
    const products = await prisma.product.findMany({ where: { id: { in: input.items.map((i) => i.productId) } } });
    const byId = new Map(products.map((p) => [p.id, p]));

    let totalCost = 0;
    const items: any[] = [];
    for (const i of input.items) {
      const cost = Number(byId.get(i.productId)?.costPrice ?? 0);
      const qtyBase = i.qty * (await factorToBase(prisma, i.productId, i.uomId));
      const subtotal = qtyBase * cost;
      totalCost += subtotal;
      items.push({ productId: i.productId, qty: qtyBase, cost, subtotal });
    }

    const transfer = await prisma.$transaction(async (tx) => {
      const number = await nextDocNumber(tx, "TF-2026", "TF");
      return tx.stockTransfer.create({
        data: {
          number,
          fromWarehouseId: input.fromWarehouseId,
          toWarehouseId: input.toWarehouseId,
          note: input.note,
          totalCost,
          items: { create: items },
        },
        include,
      });
    });
    await audit({ userId: req.user?.sub, action: "REQUEST", entity: "StockTransfer", entityId: transfer.id, after: transfer, ip: req.ip });
    res.status(201);
    ok(res, transfer);
  }),
);

router.post(
  "/:id/approve",
  asyncHandler(async (req, res) => {
    const t = await prisma.stockTransfer.findUnique({ where: { id: req.params.id } });
    if (!t) throw ApiError.notFound("Transfer tidak ditemukan");
    if (t.status !== "REQUESTED") throw ApiError.badRequest(`Status sudah ${t.status}`);
    const updated = await prisma.stockTransfer.update({ where: { id: t.id }, data: { status: "APPROVED", approvedAt: new Date() }, include });
    await audit({ userId: req.user?.sub, action: "APPROVE", entity: "StockTransfer", entityId: t.id, ip: req.ip });
    ok(res, updated);
  }),
);

router.post(
  "/:id/reject",
  asyncHandler(async (req, res) => {
    const t = await prisma.stockTransfer.findUnique({ where: { id: req.params.id } });
    if (!t) throw ApiError.notFound("Transfer tidak ditemukan");
    if (!["REQUESTED", "APPROVED"].includes(t.status)) throw ApiError.badRequest("Tidak bisa ditolak");
    const updated = await prisma.stockTransfer.update({ where: { id: t.id }, data: { status: "REJECTED" }, include });
    await audit({ userId: req.user?.sub, action: "REJECT", entity: "StockTransfer", entityId: t.id, ip: req.ip });
    ok(res, updated);
  }),
);

/**
 * DISPATCH (pusat mengirim): stok keluar dari gudang asal, nilainya pindah ke
 * "Persediaan Dalam Perjalanan". Status → IN_TRANSIT.
 *   Dr Persediaan Dalam Perjalanan   totalCost
 *     Cr Persediaan                       totalCost
 */
router.post(
  "/:id/dispatch",
  asyncHandler(async (req, res) => {
    const result = await prisma.$transaction(async (tx) => {
      const t = await tx.stockTransfer.findUnique({ where: { id: req.params.id }, include: { items: true } });
      if (!t) throw ApiError.notFound("Transfer tidak ditemukan");
      if (t.status !== "APPROVED") throw ApiError.badRequest("Harus disetujui dulu sebelum dikirim");

      const method = (await getSettings()).inventoryMethod as "FIFO" | "LIFO" | "AVERAGE";
      for (const it of t.items) {
        // Konsumsi lapisan biaya di gudang asal (barang keluar dari sumber) → nilai HPP.
        const outCost = await consumeCost(tx, { productId: it.productId, warehouseId: t.fromWarehouseId, qty: Number(it.qty), method, fallbackUnitCost: Number(it.cost) });
        await moveStock(tx, {
          productId: it.productId,
          warehouseId: t.fromWarehouseId,
          type: "TRANSFER",
          qty: -Number(it.qty),
          refType: "TF",
          refId: t.id,
          note: `Kirim transfer ${t.number}`,
          value: -outCost,
        });
      }
      await postJournal(tx, {
        memo: `Pengiriman transfer ${t.number} (barang dalam perjalanan)`,
        refType: "TF_DISPATCH",
        refId: t.id,
        lines: [
          { accountCode: ACC.GOODS_IN_TRANSIT, debit: Number(t.totalCost) },
          { accountCode: ACC.INVENTORY, credit: Number(t.totalCost) },
        ],
      });
      return tx.stockTransfer.update({ where: { id: t.id }, data: { status: "IN_TRANSIT", dispatchedAt: new Date() }, include });
    });
    await audit({ userId: req.user?.sub, action: "DISPATCH", entity: "StockTransfer", entityId: result.id, ip: req.ip });
    await notify({ type: "TRANSFER", title: "Transfer dikirim", message: `${result.number} • ${result.fromWarehouse.name} → ${result.toWarehouse.name}`, link: "/transfers" });
    ok(res, result);
  }),
);

/**
 * RECEIVE (cabang menerima): stok masuk ke gudang tujuan, akun barang dalam
 * perjalanan dikosongkan. Status → RECEIVED.
 *   Dr Persediaan (gudang cabang)    totalCost
 *     Cr Persediaan Dalam Perjalanan      totalCost
 */
router.post(
  "/:id/receive",
  asyncHandler(async (req, res) => {
    const result = await prisma.$transaction(async (tx) => {
      const t = await tx.stockTransfer.findUnique({ where: { id: req.params.id }, include: { items: true } });
      if (!t) throw ApiError.notFound("Transfer tidak ditemukan");
      if (t.status !== "IN_TRANSIT") throw ApiError.badRequest("Barang belum dikirim");

      for (const it of t.items) {
        await moveStock(tx, {
          productId: it.productId,
          warehouseId: t.toWarehouseId,
          type: "TRANSFER",
          qty: Number(it.qty),
          refType: "TF",
          refId: t.id,
          note: `Terima transfer ${t.number}`,
          value: Number(it.qty) * Number(it.cost),
        });
        // Buat lapisan biaya di gudang tujuan senilai harga pokok transfer.
        await addCostLayer(tx, { productId: it.productId, warehouseId: t.toWarehouseId, qty: Number(it.qty), unitCost: Number(it.cost), refType: "TF", refId: t.id });
      }
      await postJournal(tx, {
        memo: `Penerimaan transfer ${t.number} di cabang`,
        refType: "TF_RECEIVE",
        refId: t.id,
        lines: [
          { accountCode: ACC.INVENTORY, debit: Number(t.totalCost) },
          { accountCode: ACC.GOODS_IN_TRANSIT, credit: Number(t.totalCost) },
        ],
      });
      return tx.stockTransfer.update({ where: { id: t.id }, data: { status: "RECEIVED", receivedAt: new Date() }, include });
    });
    await audit({ userId: req.user?.sub, action: "RECEIVE", entity: "StockTransfer", entityId: result.id, ip: req.ip });
    ok(res, result);
  }),
);

export default router;
