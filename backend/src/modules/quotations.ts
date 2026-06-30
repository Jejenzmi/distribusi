import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { ok, asyncHandler, ApiError } from "../lib/http.js";
import { nextDocNumber } from "../lib/sequence.js";
import { getPpnRate } from "../lib/settings.js";
import { resolvePrice } from "../services/pricing.js";
import { audit } from "../lib/audit.js";

const router = Router();

const itemSchema = z.object({ productId: z.string().min(1), qty: z.coerce.number().positive(), price: z.coerce.number().nonnegative() });
const createSchema = z.object({
  customerId: z.string().min(1),
  withTax: z.boolean().default(true),
  discount: z.coerce.number().nonnegative().default(0),
  validUntil: z.coerce.date().optional(),
  note: z.string().optional(),
  items: z.array(itemSchema).min(1),
});

router.get(
  "/",
  asyncHandler(async (_req, res) => {
    const rows = await prisma.salesQuotation.findMany({ include: { customer: true, items: { include: { product: true } } }, orderBy: { createdAt: "desc" }, take: 100 });
    ok(res, rows);
  }),
);

router.post(
  "/",
  asyncHandler(async (req, res) => {
    const input = createSchema.parse(req.body);
    // Penegakan price-list (sama seperti Sales Order): hanya sales.price.override boleh harga manual.
    const cust = await prisma.customer.findUnique({ where: { id: input.customerId }, select: { channel: true } });
    const canOverride = req.user?.role === "admin" || (req.user?.permissions ?? []).includes("sales.price.override");
    const lines: any[] = [];
    for (const i of input.items) {
      const price = canOverride ? i.price : (await resolvePrice(i.productId, cust?.channel ?? null, i.qty)).price;
      lines.push({ productId: i.productId, qty: i.qty, price, subtotal: i.qty * price });
    }
    const subtotal = lines.reduce((s, i) => s + i.subtotal, 0);
    const discount = Math.min(input.discount, subtotal);
    const taxAmount = input.withTax ? (subtotal - discount) * (await getPpnRate()) : 0;
    const quo = await prisma.$transaction(async (tx) => {
      const number = await nextDocNumber(tx, "QUO-2026", "QUO");
      return tx.salesQuotation.create({
        data: {
          number, customerId: input.customerId, withTax: input.withTax, validUntil: input.validUntil, note: input.note,
          subtotal, discount, taxAmount, total: subtotal - discount + taxAmount,
          items: { create: lines },
        },
        include: { customer: true, items: { include: { product: true } } },
      });
    });
    await audit({ userId: req.user?.sub, action: "CREATE", entity: "SalesQuotation", entityId: quo.id, after: quo, ip: req.ip });
    res.status(201);
    ok(res, quo);
  }),
);

// Ubah status: SENT / ACCEPTED / REJECTED.
router.post(
  "/:id/status",
  asyncHandler(async (req, res) => {
    const status = z.object({ status: z.enum(["SENT", "ACCEPTED", "REJECTED"]) }).parse(req.body).status;
    const quo = await prisma.salesQuotation.findUnique({ where: { id: req.params.id } });
    if (!quo) throw ApiError.notFound("Penawaran tidak ditemukan");
    if (quo.status === "CONVERTED") throw ApiError.badRequest("Penawaran sudah jadi SO");
    const updated = await prisma.salesQuotation.update({ where: { id: quo.id }, data: { status } });
    ok(res, updated);
  }),
);

// Konversi penawaran → Sales Order (DRAFT). Bisa langsung dikonfirmasi di menu Penjualan.
router.post(
  "/:id/convert",
  asyncHandler(async (req, res) => {
    const warehouseId = z.object({ warehouseId: z.string().min(1) }).parse(req.body).warehouseId;
    const quo = await prisma.salesQuotation.findUnique({ where: { id: req.params.id }, include: { items: true } });
    if (!quo) throw ApiError.notFound("Penawaran tidak ditemukan");
    if (quo.status === "CONVERTED") throw ApiError.badRequest("Penawaran sudah dikonversi");
    if (quo.status === "REJECTED") throw ApiError.badRequest("Penawaran ditolak, tidak bisa dikonversi");

    const so = await prisma.$transaction(async (tx) => {
      const number = await nextDocNumber(tx, "SO-2026", "SO");
      const order = await tx.salesOrder.create({
        data: {
          number, customerId: quo.customerId, warehouseId,
          subtotal: quo.subtotal, discount: quo.discount, taxAmount: quo.taxAmount, total: quo.total,
          note: `Dari penawaran ${quo.number}`,
          items: { create: quo.items.map((i) => ({ productId: i.productId, qty: i.qty, price: i.price, subtotal: i.subtotal })) },
        },
      });
      await tx.salesQuotation.update({ where: { id: quo.id }, data: { status: "CONVERTED", salesOrderId: order.id } });
      return order;
    });
    await audit({ userId: req.user?.sub, action: "CONVERT", entity: "SalesQuotation", entityId: quo.id, after: so, ip: req.ip });
    ok(res, so);
  }),
);

export default router;
