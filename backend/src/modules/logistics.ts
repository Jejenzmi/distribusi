import { Router } from "express";
import { z } from "zod";
import multer from "multer";
import { prisma } from "../lib/prisma.js";
import { ok, asyncHandler, ApiError } from "../lib/http.js";
import { branchWarehouseIds } from "../lib/scope.js";
import { nextDocNumber } from "../lib/sequence.js";
import { postJournal, ACC } from "../services/accounting.js";
import { putObject, getObjectStream, storageEnabled } from "../services/storage.js";
import { notify } from "../services/notify.js";
import { audit } from "../lib/audit.js";

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024 } });

// ── List shipments ──
router.get(
  "/shipments",
  asyncHandler(async (req, res) => {
    const status = req.query.status as string | undefined;
    const bIds = await branchWarehouseIds(req);
    const rows = await prisma.shipment.findMany({
      where: { status: (status as any) || undefined, ...(bIds ? { salesOrder: { warehouseId: { in: bIds } } } : {}) },
      include: { customer: true, salesOrder: { select: { number: true } } },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    ok(res, rows);
  }),
);

// ── Monitoring pengiriman: ringkasan internal vs vendor, status, & total ongkir ──
router.get(
  "/summary",
  asyncHandler(async (_req, res) => {
    const ships = await prisma.shipment.findMany({
      select: { carrierType: true, status: true, shippingCost: true },
    });
    const internal = ships.filter((s) => s.carrierType !== "VENDOR");
    const vendor = ships.filter((s) => s.carrierType === "VENDOR");
    const byStatus = (arr: typeof ships) => ({
      PENDING: arr.filter((s) => s.status === "PENDING").length,
      IN_TRANSIT: arr.filter((s) => s.status === "IN_TRANSIT").length,
      DELIVERED: arr.filter((s) => s.status === "DELIVERED").length,
    });
    ok(res, {
      total: ships.length,
      internal: { count: internal.length, status: byStatus(internal) },
      vendor: {
        count: vendor.length,
        status: byStatus(vendor),
        totalShippingCost: vendor.reduce((s, x) => s + Number(x.shippingCost), 0),
      },
      delivered: ships.filter((s) => s.status === "DELIVERED").length,
      inTransit: ships.filter((s) => s.status === "IN_TRANSIT").length,
      pending: ships.filter((s) => s.status === "PENDING").length,
    });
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
  carrierType: z.enum(["INTERNAL", "VENDOR"]).default("INTERNAL"),
  // Internal (armada sendiri)
  driverName: z.string().optional(),
  vehicleNo: z.string().optional(),
  // Vendor (ekspedisi/3PL)
  carrierVendorId: z.string().optional(),
  carrierName: z.string().optional(),
  trackingNo: z.string().optional(),
  shippingCost: z.coerce.number().nonnegative().default(0),
});
router.post(
  "/shipments",
  asyncHandler(async (req, res) => {
    const input = createSchema.parse(req.body);
    const so = await prisma.salesOrder.findUnique({ where: { id: input.salesOrderId }, include: { shipment: true } });
    if (!so) throw ApiError.notFound("Sales order tidak ditemukan");
    if (so.status !== "INVOICED") throw ApiError.badRequest("Hanya order yang sudah difaktur bisa dikirim");
    if (so.shipment) throw ApiError.badRequest("Surat jalan untuk order ini sudah dibuat");
    if (input.carrierType === "VENDOR" && !input.carrierVendorId && !input.carrierName)
      throw ApiError.badRequest("Forwarder/transporter wajib dipilih untuk pengiriman pihak ketiga");

    // Forwarder/transporter diambil dari master Vendor → simpan namanya untuk dokumen.
    let carrierName = input.carrierName;
    if (input.carrierType === "VENDOR" && input.carrierVendorId) {
      const v = await prisma.vendor.findUnique({ where: { id: input.carrierVendorId } });
      if (!v) throw ApiError.badRequest("Transporter tidak ditemukan di master vendor");
      carrierName = v.name;
    }

    const shipment = await prisma.$transaction(async (tx) => {
      const number = await nextDocNumber(tx, "DO-2026", "DO");
      return tx.shipment.create({
        data: {
          number,
          salesOrderId: so.id,
          customerId: so.customerId,
          carrierType: input.carrierType,
          carrierVendorId: input.carrierType === "VENDOR" ? input.carrierVendorId : null,
          carrierName: input.carrierType === "VENDOR" ? carrierName : null,
          trackingNo: input.trackingNo, // No. SPK / Manifest
          shippingCost: input.carrierType === "VENDOR" ? input.shippingCost : 0,
          driverName: input.driverName, // driver (internal atau dari transporter)
          vehicleNo: input.vehicleNo, // kendaraan/truk
        },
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

    const updated = await prisma.$transaction(async (tx) => {
      const u = await tx.shipment.update({
        where: { id: ship.id },
        data: {
          status: "IN_TRANSIT",
          dispatchedAt: new Date(),
          lastLat: lat,
          lastLng: lng,
          positions: lat != null && lng != null ? { create: { lat, lng, note: "Berangkat dari gudang" } } : undefined,
        },
      });
      // Pengiriman via VENDOR (3PL): akui beban ongkir + hutang ke ekspedisi saat barang diserahkan.
      //   Dr Beban Ongkos Kirim (6-1100)
      //     Cr Hutang Usaha (2-1000)
      if (ship.carrierType === "VENDOR" && Number(ship.shippingCost) > 0) {
        await postJournal(tx, {
          memo: `Ongkir ${ship.number} via ${ship.carrierName ?? "ekspedisi"}`,
          refType: "SHIP_FREIGHT",
          refId: ship.id,
          lines: [
            { accountCode: ACC.FREIGHT_OUT, debit: Number(ship.shippingCost) },
            { accountCode: ACC.AP, credit: Number(ship.shippingCost) },
          ],
        });
      }
      return u;
    });
    await audit({ userId: req.user?.sub, action: "DISPATCH", entity: "Shipment", entityId: ship.id, ip: req.ip });
    ok(res, updated);
  }),
);

// ── Lunasi biaya angkut ke transporter (forwarder) ──
//   Dr Hutang Usaha (2-1000)
//     Cr Kas (1-1000)
router.post(
  "/shipments/:id/pay-freight",
  asyncHandler(async (req, res) => {
    const ship = await prisma.shipment.findUnique({ where: { id: req.params.id } });
    if (!ship) throw ApiError.notFound("Pengiriman tidak ditemukan");
    if (ship.carrierType !== "VENDOR" || Number(ship.shippingCost) <= 0) throw ApiError.badRequest("Tidak ada biaya angkut untuk dilunasi");
    if (ship.freightPaid) throw ApiError.badRequest("Biaya angkut sudah dilunasi");

    const updated = await prisma.$transaction(async (tx) => {
      await postJournal(tx, {
        memo: `Pelunasan ongkir ${ship.number} ke ${ship.carrierName ?? "transporter"}`,
        refType: "SHIP_FREIGHT_PAY",
        refId: ship.id,
        lines: [
          { accountCode: ACC.AP, debit: Number(ship.shippingCost) },
          { accountCode: ACC.CASH, credit: Number(ship.shippingCost) },
        ],
      });
      return tx.shipment.update({ where: { id: ship.id }, data: { freightPaid: true, freightPaidAt: new Date() } });
    });
    await audit({ userId: req.user?.sub, action: "PAY_FREIGHT", entity: "Shipment", entityId: ship.id, ip: req.ip });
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
    await notify({ type: "SHIPMENT", title: "Pengiriman terkirim (POD)", message: `${ship.number} • diterima ${input.podReceiver}`, link: "/logistics" });
    ok(res, updated);
  }),
);

// ── Upload foto bukti terima (POD) ke MinIO ──
router.post(
  "/shipments/:id/pod-photo",
  upload.single("photo"),
  asyncHandler(async (req, res) => {
    if (!storageEnabled) throw ApiError.badRequest("Penyimpanan foto (MinIO) belum dikonfigurasi");
    const file = (req as any).file as { buffer: Buffer; mimetype: string } | undefined;
    if (!file) throw ApiError.badRequest("File foto tidak ada");
    if (!file.mimetype.startsWith("image/")) throw ApiError.badRequest("File harus berupa gambar");

    const ship = await prisma.shipment.findUnique({ where: { id: req.params.id } });
    if (!ship) throw ApiError.notFound("Pengiriman tidak ditemukan");

    const ext = file.mimetype.split("/")[1] || "jpg";
    const objectName = `${ship.number}-${Date.now()}.${ext}`;
    await putObject(objectName, file.buffer, file.mimetype);

    const updated = await prisma.shipment.update({ where: { id: ship.id }, data: { podPhotoUrl: objectName } });
    await audit({ userId: req.user?.sub, action: "POD_PHOTO", entity: "Shipment", entityId: ship.id, ip: req.ip });
    ok(res, { podPhotoUrl: updated.podPhotoUrl });
  }),
);

// ── Stream foto POD (lewat backend; MinIO tetap internal) ──
router.get(
  "/shipments/:id/pod-photo",
  asyncHandler(async (req, res) => {
    const ship = await prisma.shipment.findUnique({ where: { id: req.params.id } });
    if (!ship?.podPhotoUrl) throw ApiError.notFound("Foto POD tidak ada");
    const stream = await getObjectStream(ship.podPhotoUrl);
    res.setHeader("Content-Type", "image/jpeg");
    res.setHeader("Cache-Control", "private, max-age=3600");
    stream.pipe(res);
  }),
);

export default router;
