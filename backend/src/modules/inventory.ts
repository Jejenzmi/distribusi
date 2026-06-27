import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { ok, asyncHandler } from "../lib/http.js";
import { moveStock } from "../services/inventory.js";
import { addCostLayer, consumeCost } from "../services/valuation.js";
import { getSettings } from "../lib/settings.js";
import { audit } from "../lib/audit.js";

const router = Router();

// Stock balances (optionally filtered by warehouse), with product info.
router.get(
  "/stock",
  asyncHandler(async (req, res) => {
    const warehouseId = req.query.warehouseId as string | undefined;
    const lowOnly = req.query.low === "1";
    const rows = await prisma.stockBalance.findMany({
      where: { warehouseId: warehouseId || undefined },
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
    const rows = await prisma.stockMovement.findMany({
      where: { productId: productId || undefined, warehouseId: warehouseId || undefined },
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
    const method = (await getSettings()).inventoryMethod as "FIFO" | "LIFO" | "AVERAGE";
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
