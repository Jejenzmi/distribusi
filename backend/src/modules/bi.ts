import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { ok, asyncHandler } from "../lib/http.js";
import { branchWarehouseIds } from "../lib/scope.js";

const router = Router();

/** Advanced BI: tren penjualan, top produk, per-channel, AR aging, perputaran stok. */
router.get(
  "/analytics",
  asyncHandler(async (req, res) => {
    // Isolasi cabang: BI ikut difilter ke gudang/pelanggan cabang user (admin lihat semua).
    const bIds = await branchWarehouseIds(req);
    const whIn = bIds ? { in: bIds } : undefined;
    const [invoices, soItems, customers, stock, bills] = await Promise.all([
      prisma.invoice.findMany({ where: bIds ? { salesOrder: { warehouseId: whIn } } : {}, include: { salesOrder: true } }),
      prisma.salesOrderItem.findMany({ where: bIds ? { order: { warehouseId: whIn } } : {}, include: { product: true, order: { include: { customer: true } } } }),
      prisma.customer.findMany({ where: bIds ? { branchId: req.user!.branchId } : {} }),
      prisma.stockBalance.findMany({ where: bIds ? { warehouseId: whIn } : {}, include: { product: true } }),
      prisma.bill.findMany({ where: bIds ? { purchaseOrder: { warehouseId: whIn } } : {} }),
    ]);

    // Tren penjualan per bulan (dari faktur) + tren COGS approx
    const byMonth = new Map<string, { revenue: number; count: number }>();
    for (const inv of invoices) {
      const m = new Date(inv.date).toISOString().slice(0, 7);
      const cur = byMonth.get(m) ?? { revenue: 0, count: 0 };
      cur.revenue += Number(inv.total);
      cur.count += 1;
      byMonth.set(m, cur);
    }
    const salesTrend = [...byMonth.entries()].sort().map(([month, v]) => ({ month, revenue: v.revenue, invoices: v.count }));

    // Top produk (by nilai dari order INVOICED)
    const prodMap = new Map<string, { name: string; sku: string; qty: number; value: number }>();
    for (const it of soItems) {
      if (it.order.status !== "INVOICED") continue;
      const cur = prodMap.get(it.productId) ?? { name: it.product.name, sku: it.product.sku, qty: 0, value: 0 };
      cur.qty += Number(it.qty);
      cur.value += Number(it.subtotal);
      prodMap.set(it.productId, cur);
    }
    const topProducts = [...prodMap.values()].sort((a, b) => b.value - a.value).slice(0, 8);

    // Penjualan per channel outlet
    const chanMap = new Map<string, number>();
    for (const it of soItems) {
      if (it.order.status !== "INVOICED") continue;
      const ch = it.order.customer.channel ?? "LAINNYA";
      chanMap.set(ch, (chanMap.get(ch) ?? 0) + Number(it.subtotal));
    }
    const salesByChannel = [...chanMap.entries()].map(([channel, value]) => ({ channel, value })).sort((a, b) => b.value - a.value);

    // AR Aging (current / 1-30 / 31-60 / >60 hari lewat jatuh tempo)
    const now = Date.now();
    const aging = { current: 0, d1_30: 0, d31_60: 0, over60: 0 };
    for (const inv of invoices) {
      const open = Number(inv.total) - Number(inv.paidAmount) - Number(inv.creditedAmount);
      if (open <= 0.001) continue;
      const due = inv.dueDate ? new Date(inv.dueDate).getTime() : now;
      const days = Math.floor((now - due) / 86400000);
      if (days <= 0) aging.current += open;
      else if (days <= 30) aging.d1_30 += open;
      else if (days <= 60) aging.d31_60 += open;
      else aging.over60 += open;
    }

    // Nilai persediaan + perputaran (COGS approx / avg inventory)
    const inventoryValue = stock.reduce((s, r) => s + Number(r.qty) * Number(r.product.costPrice), 0);
    const totalCOGS = soItems
      .filter((it) => it.order.status === "INVOICED")
      .reduce((s, it) => s + Number(it.qty) * Number(it.product.costPrice), 0);
    const turnover = inventoryValue > 0 ? totalCOGS / inventoryValue : 0;

    const kpi = {
      revenue: invoices.reduce((s, i) => s + Number(i.total), 0),
      arOutstanding: invoices.reduce((s, i) => s + (Number(i.total) - Number(i.paidAmount) - Number(i.creditedAmount)), 0),
      apOutstanding: bills.reduce((s, b) => s + (Number(b.total) - Number(b.paidAmount) - Number(b.debitedAmount)), 0),
      inventoryValue,
      turnover,
      customers: customers.length,
    };

    ok(res, { kpi, salesTrend, topProducts, salesByChannel, aging });
  }),
);

export default router;
