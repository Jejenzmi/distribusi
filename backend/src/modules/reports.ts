import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { ok, asyncHandler } from "../lib/http.js";

const router = Router();

router.get(
  "/dashboard",
  asyncHandler(async (_req, res) => {
    const [
      productCount,
      customerCount,
      vendorCount,
      soCount,
      poCount,
      invoices,
      bills,
      lowStock,
      recentSO,
    ] = await Promise.all([
      prisma.product.count(),
      prisma.customer.count(),
      prisma.vendor.count(),
      prisma.salesOrder.count(),
      prisma.purchaseOrder.count(),
      prisma.invoice.findMany(),
      prisma.bill.findMany(),
      prisma.stockBalance.findMany({ include: { product: true, warehouse: true } }),
      prisma.salesOrder.findMany({
        include: { customer: true },
        orderBy: { createdAt: "desc" },
        take: 5,
      }),
    ]);

    const arOutstanding = invoices.reduce((s, i) => s + (Number(i.total) - Number(i.paidAmount) - Number(i.creditedAmount)), 0);
    const apOutstanding = bills.reduce((s, b) => s + (Number(b.total) - Number(b.paidAmount)), 0);
    const salesTotal = invoices.reduce((s, i) => s + Number(i.total), 0);
    const low = lowStock.filter(
      (r) => Number(r.product.minStock) > 0 && Number(r.qty) <= Number(r.product.minStock),
    );

    ok(res, {
      counts: { products: productCount, customers: customerCount, vendors: vendorCount, salesOrders: soCount, purchaseOrders: poCount },
      finance: { arOutstanding, apOutstanding, salesTotal },
      lowStock: low.map((r) => ({ product: r.product.name, warehouse: r.warehouse.name, qty: Number(r.qty), minStock: Number(r.product.minStock) })),
      recentSalesOrders: recentSO.map((o) => ({ id: o.id, number: o.number, customer: o.customer.name, total: Number(o.total), status: o.status })),
    });
  }),
);

export default router;
