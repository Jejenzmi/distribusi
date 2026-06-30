import { Router } from "express";
import { z } from "zod";
import multer from "multer";
import { prisma } from "../lib/prisma.js";
import { ok, asyncHandler, ApiError } from "../lib/http.js";
import { requirePermission } from "../middleware/auth.js";
import { putObject, getObjectStream, storageEnabled } from "../services/storage.js";
import { getSettings } from "../lib/settings.js";
import { notify } from "../services/notify.js";
import { audit } from "../lib/audit.js";

/** Kirim notifikasi ke user salesman (jika ter-link). */
async function notifySalesman(salesmanId: string, title: string, message: string) {
  const u = await prisma.user.findUnique({ where: { salesmanId } });
  if (u) await notify({ userId: u.id, type: "VISIT", title, message, link: "/journey" });
}

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024 } });

/** Jarak dua titik GPS dalam meter (Haversine). */
function distanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}
function dayRange(dateStr?: string) {
  const d = dateStr ? new Date(dateStr) : new Date();
  const gte = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  return { gte, lt: new Date(gte.getTime() + 86400000) };
}

function periodRange(period: string) {
  const [y, m] = period.split("-").map(Number);
  return { gte: new Date(y, m - 1, 1), lt: new Date(y, m, 1) };
}

/** Returns the caller's own salesmanId if they are a salesman-role user, else null. */
function ownSalesman(req: any): string | null {
  return req.user?.role === "salesman" ? (req.user.salesmanId ?? "__none__") : null;
}

// ───────── Salesman ─────────
router.get(
  "/salesmen",
  asyncHandler(async (_req, res) => {
    const rows = await prisma.salesman.findMany({ orderBy: { code: "asc" } });
    ok(res, rows);
  }),
);

const salesmanSchema = z.object({
  code: z.string().min(1),
  name: z.string().min(1),
  phone: z.string().optional(),
  area: z.string().optional(),
  commissionRate: z.coerce.number().min(0).max(1).default(0), // fraksi
});
router.post(
  "/salesmen",
  asyncHandler(async (req, res) => {
    const data = salesmanSchema.parse(req.body);
    const row = await prisma.salesman.create({ data });
    await audit({ userId: req.user?.sub, action: "CREATE", entity: "Salesman", entityId: row.id, after: row, ip: req.ip });
    res.status(201);
    ok(res, row);
  }),
);

router.put(
  "/salesmen/:id",
  asyncHandler(async (req, res) => {
    const data = salesmanSchema.partial().omit({ code: true }).parse(req.body);
    const row = await prisma.salesman.update({ where: { id: req.params.id }, data });
    ok(res, row);
  }),
);

// ───────── Targets ─────────
const targetSchema = z.object({ salesmanId: z.string().min(1), period: z.string().regex(/^\d{4}-\d{2}$/), targetAmount: z.coerce.number().nonnegative() });
router.post(
  "/targets",
  asyncHandler(async (req, res) => {
    const input = targetSchema.parse(req.body);
    const row = await prisma.salesTarget.upsert({
      where: { salesmanId_period: { salesmanId: input.salesmanId, period: input.period } },
      create: input,
      update: { targetAmount: input.targetAmount },
    });
    ok(res, row);
  }),
);

// ───────── Visits (check-in) ─────────
router.get(
  "/visits",
  asyncHandler(async (req, res) => {
    const own = ownSalesman(req);
    const salesmanId = own ?? (req.query.salesmanId as string | undefined);
    const rows = await prisma.salesVisit.findMany({
      where: { salesmanId: salesmanId || undefined },
      include: { salesman: { select: { name: true, code: true } } },
      orderBy: { checkInAt: "desc" },
      take: 100,
    });
    ok(res, rows);
  }),
);

const visitSchema = z.object({
  salesmanId: z.string().min(1),
  customerId: z.string().optional(),
  customerName: z.string().optional(),
  purpose: z.enum(["KANVASING", "TAKING_ORDER", "COLLECTION", "SURVEY"]),
  result: z.string().optional(),
  note: z.string().optional(),
  lat: z.coerce.number().optional(),
  lng: z.coerce.number().optional(),
});
router.post(
  "/visits",
  asyncHandler(async (req, res) => {
    const data = visitSchema.parse(req.body);
    const own = ownSalesman(req);
    if (own) data.salesmanId = own; // salesman hanya bisa check-in atas namanya sendiri
    const row = await prisma.salesVisit.create({ data });
    await audit({ userId: req.user?.sub, action: "CHECKIN", entity: "SalesVisit", entityId: row.id, ip: req.ip });
    res.status(201);
    ok(res, row);
  }),
);

// ───────── Performance: realisasi vs target + komisi ─────────
router.get(
  "/performance",
  asyncHandler(async (req, res) => {
    const period = z.string().regex(/^\d{4}-\d{2}$/).parse(req.query.period ?? "");
    const range = periodRange(period);
    const own = ownSalesman(req);
    const salesmen = await prisma.salesman.findMany({
      where: { isActive: true, id: own ? own : undefined },
      include: { targets: { where: { period } } },
      orderBy: { code: "asc" },
    });

    const rows = await Promise.all(
      salesmen.map(async (s) => {
        const orders = await prisma.salesOrder.findMany({
          where: { salesmanId: s.id, status: "INVOICED", date: { gte: range.gte, lt: range.lt } },
        });
        const realisasi = orders.reduce((a, o) => a + Number(o.total), 0);
        const target = Number(s.targets[0]?.targetAmount ?? 0);
        const rate = Number(s.commissionRate);
        const visits = await prisma.salesVisit.count({ where: { salesmanId: s.id, checkInAt: { gte: range.gte, lt: range.lt } } });
        return {
          salesmanId: s.id,
          code: s.code,
          name: s.name,
          area: s.area,
          target,
          realisasi,
          achievement: target > 0 ? realisasi / target : 0,
          commissionRate: rate,
          commission: realisasi * rate,
          orderCount: orders.length,
          visitCount: visits,
        };
      }),
    );
    ok(res, rows, { period });
  }),
);

// ═════════ Rencana Kunjungan (Journey Plan) ═════════

// Daftar rencana (SPV/admin: semua/timnya by query; salesman: miliknya).
router.get(
  "/plans",
  asyncHandler(async (req, res) => {
    const own = ownSalesman(req);
    const range = req.query.date ? dayRange(req.query.date as string) : undefined;
    const where: any = {
      salesmanId: own ?? (req.query.salesmanId as string) ?? undefined,
      planDate: range ? { gte: range.gte, lt: range.lt } : undefined,
    };
    const rows = await prisma.visitPlan.findMany({
      where,
      include: { salesman: { select: { name: true, code: true } }, customer: { select: { name: true, address: true, lat: true, lng: true } } },
      orderBy: [{ planDate: "desc" }, { createdAt: "asc" }],
      take: 200,
    });
    ok(res, rows);
  }),
);

// Kunjungan HARI INI untuk salesman yang login.
router.get(
  "/plans/today",
  asyncHandler(async (req, res) => {
    const own = ownSalesman(req) ?? (req.query.salesmanId as string | undefined);
    const r = dayRange();
    const rows = await prisma.visitPlan.findMany({
      where: { salesmanId: own || undefined, planDate: { gte: r.gte, lt: r.lt } },
      include: { customer: { select: { name: true, address: true, lat: true, lng: true } } },
      orderBy: { createdAt: "asc" },
    });
    const radius = (await getSettings()).visitRadiusMeters;
    ok(res, { radiusMeters: radius, plans: rows });
  }),
);

// SPV menyusun rencana (boleh banyak outlet sekaligus untuk 1 salesman 1 tanggal).
const planSchema = z.object({
  salesmanId: z.string().min(1),
  planDate: z.coerce.date(),
  items: z.array(z.object({ customerId: z.string().min(1), purpose: z.enum(["KANVASING", "TAKING_ORDER", "COLLECTION", "SURVEY"]).default("KANVASING"), note: z.string().optional() })).min(1),
});
router.post(
  "/plans",
  requirePermission("sfa.plan.write"),
  asyncHandler(async (req, res) => {
    const input = planSchema.parse(req.body);
    const created = await prisma.$transaction(
      input.items.map((it) =>
        prisma.visitPlan.create({
          data: { salesmanId: input.salesmanId, customerId: it.customerId, planDate: input.planDate, purpose: it.purpose, note: it.note, createdById: req.user?.sub },
        }),
      ),
    );
    await audit({ userId: req.user?.sub, action: "CREATE", entity: "VisitPlan", entityId: created.map((c) => c.id).join(","), ip: req.ip });
    await notifySalesman(input.salesmanId, "Rute kunjungan baru 🗺️", `SPV menerbitkan ${created.length} kunjungan untuk ${new Date(input.planDate).toLocaleDateString("id-ID", { day: "2-digit", month: "short" })}`);
    res.status(201);
    ok(res, { created: created.length });
  }),
);

router.delete(
  "/plans/:id",
  requirePermission("sfa.plan.write"),
  asyncHandler(async (req, res) => {
    const p = await prisma.visitPlan.findUnique({ where: { id: req.params.id } });
    if (!p) throw ApiError.notFound("Rencana tidak ditemukan");
    if (p.status !== "PLANNED") throw ApiError.badRequest("Kunjungan sudah berjalan, tak bisa dihapus");
    await prisma.visitPlan.delete({ where: { id: req.params.id } });
    ok(res, {});
  }),
);

// CHECK-IN di lokasi: validasi radius dari titik outlet.
router.post(
  "/plans/:id/checkin",
  asyncHandler(async (req, res) => {
    const { lat, lng } = z.object({ lat: z.coerce.number(), lng: z.coerce.number() }).parse(req.body);
    const plan = await prisma.visitPlan.findUnique({ where: { id: req.params.id }, include: { customer: true } });
    if (!plan) throw ApiError.notFound("Rencana tidak ditemukan");
    const own = ownSalesman(req);
    if (own && own !== plan.salesmanId) throw ApiError.forbidden("Bukan kunjungan Anda");
    if (plan.checkInAt) throw ApiError.badRequest("Sudah check-in");

    const radius = (await getSettings()).visitRadiusMeters;
    let dist: number | null = null;
    if (plan.customer.lat != null && plan.customer.lng != null) {
      dist = distanceMeters(lat, lng, plan.customer.lat, plan.customer.lng);
      if (dist > radius) throw ApiError.badRequest(`Di luar radius kunjungan: ${dist} m dari outlet (maks ${radius} m). Dekati lokasi outlet.`);
    }
    const updated = await prisma.visitPlan.update({
      where: { id: plan.id },
      data: { status: "CHECKED_IN", checkInAt: new Date(), checkInLat: lat, checkInLng: lng, checkInDistanceM: dist },
    });
    await audit({ userId: req.user?.sub, action: "CHECKIN", entity: "VisitPlan", entityId: plan.id, ip: req.ip });
    ok(res, updated);
  }),
);

// CHECK-OUT (selesai kunjungan).
router.post(
  "/plans/:id/checkout",
  asyncHandler(async (req, res) => {
    const { lat, lng, result } = z.object({ lat: z.coerce.number(), lng: z.coerce.number(), result: z.string().optional() }).parse(req.body);
    const plan = await prisma.visitPlan.findUnique({ where: { id: req.params.id } });
    if (!plan) throw ApiError.notFound("Rencana tidak ditemukan");
    if (!plan.checkInAt) throw ApiError.badRequest("Belum check-in");
    const updated = await prisma.visitPlan.update({
      where: { id: plan.id },
      data: { status: "DONE", checkOutAt: new Date(), checkOutLat: lat, checkOutLng: lng, result },
    });
    await audit({ userId: req.user?.sub, action: "CHECKOUT", entity: "VisitPlan", entityId: plan.id, ip: req.ip });
    ok(res, updated);
  }),
);

// Foto bukti kunjungan.
router.post(
  "/plans/:id/photo",
  upload.single("photo"),
  asyncHandler(async (req, res) => {
    if (!req.file) throw ApiError.badRequest("File foto tidak ada");
    if (!storageEnabled) throw ApiError.badRequest("Penyimpanan objek belum aktif");
    const name = `visit/${req.params.id}-${Date.now()}.jpg`;
    await putObject(name, req.file.buffer, req.file.mimetype);
    await prisma.visitPlan.update({ where: { id: req.params.id }, data: { photoUrl: name } });
    ok(res, { photoUrl: name });
  }),
);
router.get(
  "/plans/:id/photo",
  asyncHandler(async (req, res) => {
    const p = await prisma.visitPlan.findUnique({ where: { id: req.params.id } });
    if (!p?.photoUrl) throw ApiError.notFound("Foto tidak ada");
    const stream = await getObjectStream(p.photoUrl);
    res.setHeader("Content-Type", "image/jpeg");
    stream.pipe(res);
  }),
);

// Kepatuhan rute (compliance) per tanggal.
router.get(
  "/plans/compliance",
  asyncHandler(async (req, res) => {
    const r = dayRange(req.query.date as string | undefined);
    const rows = await prisma.visitPlan.findMany({ where: { planDate: { gte: r.gte, lt: r.lt } }, include: { salesman: { select: { name: true } } } });
    const total = rows.length;
    const done = rows.filter((p) => p.status === "DONE").length;
    const checkedIn = rows.filter((p) => p.status === "CHECKED_IN").length;
    ok(res, { total, done, checkedIn, planned: total - done - checkedIn, compliancePct: total ? Math.round((done / total) * 100) : 0 });
  }),
);

// ═════════ Jadwal Mingguan Berulang (Visit Schedule) ═════════
router.get(
  "/schedules",
  asyncHandler(async (req, res) => {
    const rows = await prisma.visitSchedule.findMany({
      where: { salesmanId: (req.query.salesmanId as string) || undefined, isActive: true },
      include: { salesman: { select: { name: true } }, customer: { select: { name: true } } },
      orderBy: [{ salesmanId: "asc" }, { dayOfWeek: "asc" }],
    });
    ok(res, rows);
  }),
);

const schedSchema = z.object({
  salesmanId: z.string().min(1),
  dayOfWeek: z.coerce.number().int().min(1).max(7),
  customerId: z.string().min(1),
  purpose: z.enum(["KANVASING", "TAKING_ORDER", "COLLECTION", "SURVEY"]).default("KANVASING"),
});
router.post(
  "/schedules",
  requirePermission("sfa.plan.write"),
  asyncHandler(async (req, res) => {
    const input = schedSchema.parse(req.body);
    const row = await prisma.visitSchedule.create({ data: { ...input, createdById: req.user?.sub } });
    res.status(201);
    ok(res, row);
  }),
);
router.delete(
  "/schedules/:id",
  requirePermission("sfa.plan.write"),
  asyncHandler(async (req, res) => {
    await prisma.visitSchedule.delete({ where: { id: req.params.id } });
    ok(res, {});
  }),
);

// Terbitkan pola mingguan → buat VisitPlan untuk satu minggu (mulai Senin = weekStart).
router.post(
  "/schedules/generate",
  requirePermission("sfa.plan.write"),
  asyncHandler(async (req, res) => {
    const weekStart = z.object({ weekStart: z.coerce.date() }).parse(req.body).weekStart;
    const monday = new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate());
    const schedules = await prisma.visitSchedule.findMany({ where: { isActive: true } });
    let created = 0;
    const notifiedSalesmen = new Set<string>();
    for (const s of schedules) {
      const planDate = new Date(monday.getTime() + (s.dayOfWeek - 1) * 86400000);
      const exists = await prisma.visitPlan.findFirst({
        where: { salesmanId: s.salesmanId, customerId: s.customerId, planDate: { gte: planDate, lt: new Date(planDate.getTime() + 86400000) } },
      });
      if (exists) continue;
      await prisma.visitPlan.create({ data: { salesmanId: s.salesmanId, customerId: s.customerId, planDate, purpose: s.purpose, createdById: req.user?.sub } });
      created++;
      notifiedSalesmen.add(s.salesmanId);
    }
    for (const sid of notifiedSalesmen) {
      await notifySalesman(sid, "Jadwal kunjungan mingguan diterbitkan 🗓️", `Rute kunjungan minggu ${monday.toLocaleDateString("id-ID", { day: "2-digit", month: "short" })} sudah tersedia`);
    }
    await audit({ userId: req.user?.sub, action: "GENERATE", entity: "VisitPlan", entityId: `week-${monday.toISOString().slice(0, 10)}`, after: { created }, ip: req.ip });
    ok(res, { created, salesmenNotified: notifiedSalesmen.size });
  }),
);

export default router;
