import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { ok, asyncHandler, ApiError } from "../lib/http.js";
import { nextDocNumber } from "../lib/sequence.js";
import { audit } from "../lib/audit.js";

const router = Router();

// ── List shipments ──
router.get(
  "/shipments",
  asyncHandler(async (req, res) => {
    const status = req.query.status as string | undefined;
    const rows = await prisma.shipment.findMany({
      where: { status: (status as any) || undefined },
      include: { customer: true, salesOrder: { select: { number: true } } },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    ok(res, rows);
  }),
);

router.get(
  "/shipments/:id",
  asyncHandler(async (req, res) => {
    const row = await prisma.shipment.findUnique({
      where: { id: req.params.id },
      include: { customer: true, salesOrder: { include: { items: { include: { product: true } } } }, positions: { orderBy: { createdAt: "asc" } } },
    });
    if (!row) throw ApiError.notFound("Pengiriman tidak ditemukan");
    ok(res, row);
  }),
);

// ── Sales orders eligible for a delivery order (invoiced, no shipment yet) ──
router.get(
  "/deliverable",
  asyncHandler(async (_req, res) => {
    const rows = await prisma.salesOrder.findMany({
      where: { status: "INVOICED", shipment: null },
      include: { customer: true },
      orderBy: { createdAt: "desc" },
    });
    ok(res, rows);
  }),
);

// ── Create surat jalan (delivery order) from a sales order ──
const createSchema = z.object({
  salesOrderId: z.string().min(1),
  driverName: z.string().optional(),
  vehicleNo: z.string().optional(),
});
router.post(
  "/shipments",
  asyncHandler(async (req, res) => {
    const input = createSchema.parse(req.body);
    const so = await prisma.salesOrder.findUnique({ where: { id: input.salesOrderId }, include: { shipment: true } });
    if (!so) throw ApiError.notFound("Sales order tidak ditemukan");
    if (so.status !== "INVOICED") throw ApiError.badRequest("Hanya order yang sudah difaktur bisa dikirim");
    if (so.shipment) throw ApiError.badRequest("Surat jalan untuk order ini sudah dibuat");

    const shipment = await prisma.$transaction(async (tx) => {
      const number = await nextDocNumber(tx, "DO-2026", "DO");
      return tx.shipment.create({
        data: { number, salesOrderId: so.id, customerId: so.customerId, driverName: input.driverName, vehicleNo: input.vehicleNo },
        include: { customer: true, salesOrder: { select: { number: true } } },
      });
    });
    await audit({ userId: req.user?.sub, action: "CREATE", entity: "Shipment", entityId: shipment.id, after: shipment, ip: req.ip });
    res.status(201);
    ok(res, shipment);
  }),
);

// ── Dispatch (berangkat) ──
const dispatchSchema = z.object({ lat: z.coerce.number().optional(), lng: z.coerce.number().optional() });
router.post(
  "/shipments/:id/dispatch",
  asyncHandler(async (req, res) => {
    const { lat, lng } = dispatchSchema.parse(req.body);
    const ship = await prisma.shipment.findUnique({ where: { id: req.params.id } });
    if (!ship) throw ApiError.notFound("Pengiriman tidak ditemukan");
    if (ship.status !== "PENDING") throw ApiError.badRequest(`Pengiriman sudah ${ship.status}`);

    const updated = await prisma.shipment.update({
      where: { id: ship.id },
      data: {
        status: "IN_TRANSIT",
        dispatchedAt: new Date(),
        lastLat: lat,
        lastLng: lng,
        positions: lat != null && lng != null ? { create: { lat, lng, note: "Berangkat dari gudang" } } : undefined,
      },
    });
    await audit({ userId: req.user?.sub, action: "DISPATCH", entity: "Shipment", entityId: ship.id, ip: req.ip });
    ok(res, updated);
  }),
);

// ── Track: tambah titik posisi GPS (simulasi transponder) ──
const trackSchema = z.object({ lat: z.coerce.number(), lng: z.coerce.number(), note: z.string().optional() });
router.post(
  "/shipments/:id/track",
  asyncHandler(async (req, res) => {
    const input = trackSchema.parse(req.body);
    const ship = await prisma.shipment.findUnique({ where: { id: req.params.id } });
    if (!ship) throw ApiError.notFound("Pengiriman tidak ditemukan");
    if (ship.status !== "IN_TRANSIT") throw ApiError.badRequest("Hanya pengiriman in-transit yang bisa dilacak");

    const updated = await prisma.shipment.update({
      where: { id: ship.id },
      data: { lastLat: input.lat, lastLng: input.lng, positions: { create: { lat: input.lat, lng: input.lng, note: input.note } } },
      include: { positions: { orderBy: { createdAt: "asc" } } },
    });
    ok(res, updated);
  }),
);

// ── POD: konfirmasi terkirim ──
const podSchema = z.object({ podReceiver: z.string().min(1), podNote: z.string().optional() });
router.post(
  "/shipments/:id/deliver",
  asyncHandler(async (req, res) => {
    const input = podSchema.parse(req.body);
    const ship = await prisma.shipment.findUnique({ where: { id: req.params.id } });
    if (!ship) throw ApiError.notFound("Pengiriman tidak ditemukan");
    if (ship.status !== "IN_TRANSIT") throw ApiError.badRequest("Hanya pengiriman in-transit yang bisa diselesaikan");

    const updated = await prisma.shipment.update({
      where: { id: ship.id },
      data: { status: "DELIVERED", deliveredAt: new Date(), podReceiver: input.podReceiver, podNote: input.podNote },
    });
    await audit({ userId: req.user?.sub, action: "DELIVER", entity: "Shipment", entityId: ship.id, after: updated, ip: req.ip });
    ok(res, updated);
  }),
);

export default router;
