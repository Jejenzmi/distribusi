import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { ok, asyncHandler, ApiError } from "../lib/http.js";
import { branchWarehouseIds, assertBranchWarehouse } from "../lib/scope.js";
import { moveStock } from "../services/inventory.js";
import { addCostLayer, consumeCost } from "../services/valuation.js";
import { postJournal, ACC } from "../services/accounting.js";
import { getSettings } from "../lib/settings.js";
import { audit } from "../lib/audit.js";

const router = Router();

// Stock balances (optionally filtered by warehouse), with product info.
router.get(
  "/stock",
  asyncHandler(async (req, res) => {
    const warehouseId = req.query.warehouseId as string | undefined;
    const lowOnly = req.query.low === "1";
    const bIds = await branchWarehouseIds(req);
    const rows = await prisma.stockBalance.findMany({
      where: { warehouseId: warehouseId || (bIds ? { in: bIds } : undefined) },
      include: { product: { include: { uom: true } }, warehouse: true },
      orderBy: { product: { name: "asc" } },
    });
    const data = rows
      .map((r) => ({
        ...r,
        low: Number(r.qty) <= Number(r.product.minStock) && Number(r.product.minStock) > 0,
      }))
      .filter((r) => (lowOnly ? r.low : true));
    ok(res, data);
  }),
);

// Stock movement / kartu stok.
router.get(
  "/movements",
  asyncHandler(async (req, res) => {
    const { productId, warehouseId } = req.query as Record<string, string>;
    const bIds = await branchWarehouseIds(req);
    const rows = await prisma.stockMovement.findMany({
      where: { productId: productId || undefined, warehouseId: warehouseId || (bIds ? { in: bIds } : undefined) },
      include: { product: true, warehouse: true },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
    ok(res, rows);
  }),
);

// Kartu Stok: rincian lapisan biaya (FIFO/LIFO) + pergerakan stok & nilai HPP per produk+gudang.
router.get(
  "/stock-card",
  asyncHandler(async (req, res) => {
    const { productId, warehouseId } = req.query as Record<string, string>;
    if (!productId || !warehouseId) throw new Error("productId & warehouseId wajib diisi");

    const [product, warehouse, balance, layers, movements] = await Promise.all([
      prisma.product.findUnique({ where: { id: productId }, include: { uom: true } }),
      prisma.warehouse.findUnique({ where: { id: warehouseId } }),
      prisma.stockBalance.findUnique({ where: { productId_warehouseId: { productId, warehouseId } } }),
      prisma.costLayer.findMany({ where: { productId, warehouseId, qtyRemaining: { gt: 0 } }, orderBy: { seq: "asc" } }),
      prisma.stockMovement.findMany({ where: { productId, warehouseId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] }),
    ]);

    const layerRows = layers.map((l) => ({
      seq: l.seq,
      date: l.createdAt,
      ref: l.refType,
      unitCost: Number(l.unitCost),
      qty: Number(l.qtyRemaining),
      value: Number(l.qtyRemaining) * Number(l.unitCost),
    }));
    const totalQty = layerRows.reduce((s, l) => s + l.qty, 0);
    const totalValue = layerRows.reduce((s, l) => s + l.value, 0);

    // Pergerakan + saldo nilai berjalan (akumulasi value).
    let runVal = 0;
    const moves = movements.map((m) => {
      const v = m.value == null ? null : Number(m.value);
      if (v != null) runVal += v;
      return {
        date: m.createdAt,
        type: m.type,
        note: m.note,
        refType: m.refType,
        inQty: Number(m.qty) > 0 ? Number(m.qty) : null,
        outQty: Number(m.qty) < 0 ? -Number(m.qty) : null,
        value: v,
        balanceQty: Number(m.balanceAfter),
        balanceValue: v != null ? runVal : null,
      };
    });

    ok(res, {
      product: product ? { id: product.id, sku: product.sku, name: product.name, uom: product.uom?.code, costPrice: Number(product.costPrice) } : null,
      warehouse: warehouse ? { code: warehouse.code, name: warehouse.name } : null,
      balanceQty: balance ? Number(balance.qty) : 0,
      layers: layerRows,
      summary: { totalQty, totalValue, avgCost: totalQty > 0 ? totalValue / totalQty : 0 },
      movements: moves,
    });
  }),
);

// Monitoring Kadaluarsa: batch (cost layer) yang sudah/akan kadaluarsa ≤ N hari.
router.get(
  "/expiring",
  asyncHandler(async (req, res) => {
    const days = Number(req.query.days ?? 90);
    const now = new Date();
    const horizon = new Date(now.getTime() + days * 86400000);
    const bIds = await branchWarehouseIds(req);
    const layers = await prisma.costLayer.findMany({
      where: { qtyRemaining: { gt: 0 }, expiryDate: { not: null, lte: horizon }, warehouseId: bIds ? { in: bIds } : undefined },
      orderBy: { expiryDate: "asc" },
    });
    const productIds = [...new Set(layers.map((l) => l.productId))];
    const whIds = [...new Set(layers.map((l) => l.warehouseId))];
    const [products, warehouses] = await Promise.all([
      prisma.product.findMany({ where: { id: { in: productIds } }, select: { id: true, sku: true, name: true } }),
      prisma.warehouse.findMany({ where: { id: { in: whIds } }, select: { id: true, name: true } }),
    ]);
    const pmap = new Map(products.map((p) => [p.id, p]));
    const wmap = new Map(warehouses.map((w) => [w.id, w]));
    const rows = layers.map((l) => {
      const d = Math.ceil((new Date(l.expiryDate!).getTime() - now.getTime()) / 86400000);
      return {
        id: l.id,
        product: pmap.get(l.productId)?.name ?? "-",
        sku: pmap.get(l.productId)?.sku ?? "-",
        warehouse: wmap.get(l.warehouseId)?.name ?? "-",
        batchNo: l.batchNo ?? "-",
        expiryDate: l.expiryDate,
        qty: Number(l.qtyRemaining),
        value: Number(l.qtyRemaining) * Number(l.unitCost),
        daysToExpiry: d,
        level: d < 0 ? "EXPIRED" : d <= 30 ? "CRITICAL" : d <= 90 ? "WARNING" : "OK",
      };
    });
    ok(res, {
      rows,
      expired: rows.filter((r) => r.level === "EXPIRED").length,
      critical: rows.filter((r) => r.level === "CRITICAL").length,
      expiredValue: rows.filter((r) => r.level === "EXPIRED").reduce((s, r) => s + r.value, 0),
    });
  }),
);

// Write-off batch kadaluarsa: keluarkan stok batch ED, posting kerugian.
//   Dr Beban Operasional (kerugian persediaan kadaluarsa) / Cr Persediaan.
router.post(
  "/write-off-expired",
  asyncHandler(async (req, res) => {
    const layerId = (req.body?.layerId as string) || undefined; // opsional: 1 batch saja
    const now = new Date();
    const layers = await prisma.costLayer.findMany({
      where: { id: layerId, qtyRemaining: { gt: 0 }, expiryDate: { not: null, lt: now } },
    });
    if (layers.length === 0) throw ApiError.badRequest("Tidak ada batch kadaluarsa untuk di-write-off");

    let totalValue = 0;
    let count = 0;
    await prisma.$transaction(async (tx) => {
      for (const l of layers) {
        const qty = Number(l.qtyRemaining);
        const value = qty * Number(l.unitCost);
        await tx.costLayer.update({ where: { id: l.id }, data: { qtyRemaining: 0 } });
        await moveStock(tx, {
          productId: l.productId,
          warehouseId: l.warehouseId,
          type: "ADJUST",
          qty: -qty,
          refType: "WRITEOFF",
          refId: l.id,
          note: `Write-off kadaluarsa batch ${l.batchNo ?? "-"}`,
          value: -value,
          allowNegative: true,
        });
        await postJournal(tx, {
          memo: `Write-off persediaan kadaluarsa batch ${l.batchNo ?? "-"}`,
          refType: "WRITEOFF",
          refId: l.id,
          lines: [{ accountCode: ACC.OPEX, debit: value }, { accountCode: ACC.INVENTORY, credit: value }],
        });
        totalValue += value;
        count++;
      }
    });
    await audit({ userId: req.user?.sub, action: "WRITEOFF", entity: "CostLayer", entityId: layerId ?? "all-expired", after: { count, totalValue }, ip: req.ip });
    ok(res, { count, totalValue });
  }),
);

// Laporan Nilai Persediaan Total (semua produk) — untuk lampiran neraca.
// Nilai = jumlah lapisan biaya tersisa (qtyRemaining × unitCost) per produk.
router.get(
  "/valuation",
  asyncHandler(async (_req, res) => {
    const [layers, products, balances] = await Promise.all([
      prisma.costLayer.findMany({ where: { qtyRemaining: { gt: 0 } }, select: { productId: true, qtyRemaining: true, unitCost: true } }),
      prisma.product.findMany({ select: { id: true, sku: true, name: true, costPrice: true, uom: { select: { code: true } } } }),
      prisma.stockBalance.groupBy({ by: ["productId"], _sum: { qty: true } }),
    ]);

    const byProd = new Map<string, { qty: number; value: number }>();
    for (const l of layers) {
      const e = byProd.get(l.productId) ?? { qty: 0, value: 0 };
      e.qty += Number(l.qtyRemaining);
      e.value += Number(l.qtyRemaining) * Number(l.unitCost);
      byProd.set(l.productId, e);
    }
    const balQty = new Map(balances.map((b) => [b.productId, Number(b._sum.qty ?? 0)]));
    const pInfo = new Map(products.map((p) => [p.id, p]));

    const rows = products
      .map((p) => {
        const layer = byProd.get(p.id);
        // Pakai lapisan biaya bila ada; jika belum (stok lama tanpa layer), pakai saldo×costPrice.
        const qty = layer ? layer.qty : balQty.get(p.id) ?? 0;
        const value = layer ? layer.value : qty * Number(p.costPrice);
        return { sku: p.sku, name: p.name, uom: p.uom?.code ?? "", qty, avgCost: qty > 0 ? value / qty : 0, value };
      })
      .filter((r) => r.qty > 0 || r.value !== 0)
      .sort((a, b) => b.value - a.value);

    void pInfo;
    const grandTotal = rows.reduce((s, r) => s + r.value, 0);
    ok(res, { rows, grandTotal, productCount: rows.length });
  }),
);

// Manual stock adjustment.
const adjustSchema = z.object({
  productId: z.string().min(1),
  warehouseId: z.string().min(1),
  qty: z.coerce.number(), // signed
  note: z.string().optional(),
});

router.post(
  "/adjust",
  asyncHandler(async (req, res) => {
    const input = adjustSchema.parse(req.body);
    await assertBranchWarehouse(req, input.warehouseId);
    const method = (await getSettings()).inventoryMethod as "FIFO" | "AVERAGE";
    const after = await prisma.$transaction(async (tx) => {
      const prod = await tx.product.findUnique({ where: { id: input.productId } });
      const unitCost = Number(prod?.costPrice ?? 0);
      let value: number;
      if (input.qty >= 0) {
        // Penyesuaian tambah → lapisan biaya baru senilai harga pokok berjalan.
        await addCostLayer(tx, { productId: input.productId, warehouseId: input.warehouseId, qty: input.qty, unitCost, refType: "ADJUST" });
        value = input.qty * unitCost;
      } else {
        // Penyesuaian kurang → konsumsi lapisan biaya.
        value = -(await consumeCost(tx, { productId: input.productId, warehouseId: input.warehouseId, qty: -input.qty, method, fallbackUnitCost: unitCost }));
      }
      return moveStock(tx, { ...input, type: "ADJUST", refType: "ADJUST", allowNegative: false, value });
    });
    await audit({ userId: req.user?.sub, action: "ADJUST", entity: "StockBalance", entityId: input.productId, after: { qty: after }, ip: req.ip });
    ok(res, { balanceAfter: after });
  }),
);

export default router;
