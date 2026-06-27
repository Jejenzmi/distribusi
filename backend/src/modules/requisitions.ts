import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { ok, asyncHandler, ApiError } from "../lib/http.js";
import { authenticate, requirePermission } from "../middleware/auth.js";
import { nextDocNumber } from "../lib/sequence.js";
import { getPpnRate } from "../lib/settings.js";
import { audit } from "../lib/audit.js";

const router = Router();
router.use(authenticate);

// ── Saran Reorder: produk dgn total stok ≤ Min Stok (ROP) ──
router.get(
  "/reorder",
  asyncHandler(async (_req, res) => {
    const [products, balances] = await Promise.all([
      prisma.product.findMany({ where: { isActive: true, minStock: { gt: 0 } }, include: { principal: true, uom: true } }),
      prisma.stockBalance.groupBy({ by: ["productId"], _sum: { qty: true } }),
    ]);
    const stock = new Map(balances.map((b) => [b.productId, Number(b._sum.qty ?? 0)]));
    const rows = products
      .map((p) => {
        const cur = stock.get(p.id) ?? 0;
        const min = Number(p.minStock);
        // Saran qty: isi sampai 2× ROP (buffer), minimal sebesar ROP.
        const suggestedQty = Math.max(Math.ceil(min * 2 - cur), Math.ceil(min));
        return {
          productId: p.id, sku: p.sku, name: p.name, uom: p.uom?.code ?? "",
          currentStock: cur, minStock: min, suggestedQty,
          costPrice: Number(p.costPrice),
          principalId: p.principalId, principal: p.principal?.name ?? null,
        };
      })
      .filter((r) => r.currentStock <= r.minStock)
      .sort((a, b) => a.currentStock / (a.minStock || 1) - b.currentStock / (b.minStock || 1));
    ok(res, rows);
  }),
);

// ── Purchase Requisition: daftar ──
router.get(
  "/",
  asyncHandler(async (_req, res) => {
    const rows = await prisma.purchaseRequisition.findMany({ include: { items: { include: { product: true } } }, orderBy: { createdAt: "desc" }, take: 100 });
    ok(res, rows);
  }),
);

const createSchema = z.object({
  warehouseId: z.string().min(1),
  note: z.string().optional(),
  items: z.array(z.object({ productId: z.string().min(1), qty: z.coerce.number().positive(), vendorId: z.string().optional() })).min(1),
});
router.post(
  "/",
  asyncHandler(async (req, res) => {
    const input = createSchema.parse(req.body);
    const pr = await prisma.$transaction(async (tx) => {
      const number = await nextDocNumber(tx, "PR-2026", "PR");
      return tx.purchaseRequisition.create({
        data: { number, warehouseId: input.warehouseId, note: input.note, requestedBy: req.user?.sub, items: { create: input.items } },
        include: { items: { include: { product: true } } },
      });
    });
    await audit({ userId: req.user?.sub, action: "CREATE", entity: "PurchaseRequisition", entityId: pr.id, after: pr, ip: req.ip });
    res.status(201);
    ok(res, pr);
  }),
);

// ── Setujui / Tolak (atasan) ──
router.post(
  "/:id/approve",
  requirePermission("purchasing.requisition.approve"),
  asyncHandler(async (req, res) => {
    const pr = await prisma.purchaseRequisition.findUnique({ where: { id: req.params.id } });
    if (!pr) throw ApiError.notFound("PR tidak ditemukan");
    if (pr.status !== "PENDING") throw ApiError.badRequest(`PR sudah ${pr.status}`);
    const updated = await prisma.purchaseRequisition.update({ where: { id: pr.id }, data: { status: "APPROVED", approvedBy: req.user?.sub, approvedAt: new Date() } });
    await audit({ userId: req.user?.sub, action: "APPROVE", entity: "PurchaseRequisition", entityId: pr.id, ip: req.ip });
    ok(res, updated);
  }),
);
router.post(
  "/:id/reject",
  requirePermission("purchasing.requisition.approve"),
  asyncHandler(async (req, res) => {
    const note = z.object({ note: z.string().optional() }).parse(req.body).note;
    const pr = await prisma.purchaseRequisition.findUnique({ where: { id: req.params.id } });
    if (!pr) throw ApiError.notFound("PR tidak ditemukan");
    if (pr.status !== "PENDING") throw ApiError.badRequest(`PR sudah ${pr.status}`);
    const updated = await prisma.purchaseRequisition.update({ where: { id: pr.id }, data: { status: "REJECTED", approvedBy: req.user?.sub, approvedAt: new Date(), rejectNote: note } });
    ok(res, updated);
  }),
);

// ── Konversi PR (APPROVED) → Purchase Order (DRAFT) utk satu vendor ──
router.post(
  "/:id/convert",
  asyncHandler(async (req, res) => {
    const vendorId = z.object({ vendorId: z.string().min(1) }).parse(req.body).vendorId;
    const pr = await prisma.purchaseRequisition.findUnique({ where: { id: req.params.id }, include: { items: { include: { product: true } } } });
    if (!pr) throw ApiError.notFound("PR tidak ditemukan");
    if (pr.status !== "APPROVED") throw ApiError.badRequest("Hanya PR yang sudah disetujui bisa dikonversi ke PO");

    const po = await prisma.$transaction(async (tx) => {
      const lines = pr.items.map((i) => ({ productId: i.productId, qty: Number(i.qty), price: Number(i.product.costPrice), subtotal: Number(i.qty) * Number(i.product.costPrice) }));
      const subtotal = lines.reduce((s, i) => s + i.subtotal, 0);
      const taxAmount = subtotal * (await getPpnRate());
      const number = await nextDocNumber(tx, "PO-2026", "PO");
      const order = await tx.purchaseOrder.create({
        data: { number, vendorId, warehouseId: pr.warehouseId, note: `Dari PR ${pr.number}`, subtotal, taxAmount, total: subtotal + taxAmount, items: { create: lines } },
      });
      await tx.purchaseRequisition.update({ where: { id: pr.id }, data: { status: "CONVERTED", purchaseOrderId: order.id } });
      return order;
    });
    await audit({ userId: req.user?.sub, action: "CONVERT", entity: "PurchaseRequisition", entityId: pr.id, after: po, ip: req.ip });
    ok(res, po);
  }),
);

export default router;
