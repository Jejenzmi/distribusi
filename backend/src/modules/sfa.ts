import { Router } from "express";
import { z } from "zod";
import multer from "multer";
import { prisma } from "../lib/prisma.js";
import { ok, asyncHandler, ApiError } from "../lib/http.js";
import { requirePermission } from "../middleware/auth.js";
import { putObject, getObjectStream, storageEnabled } from "../services/storage.js";
import { getSettings } from "../lib/settings.js";
import { notify } from "../services/notify.js";
import { postJournal, ACC, ensureAccount } from "../services/accounting.js";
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

// ═════════ Dashboard KPI SFA ═════════
// Effective Call, Strike Rate, Drop Size, Coverage, Call Rate — per periode & per salesman.
router.get(
  "/kpi",
  asyncHandler(async (req, res) => {
    const now = new Date();
    const from = req.query.from ? new Date(req.query.from as string) : new Date(now.getFullYear(), now.getMonth(), 1);
    const toRaw = req.query.to ? new Date(req.query.to as string) : now;
    const to = new Date(toRaw.getFullYear(), toRaw.getMonth(), toRaw.getDate() + 1); // inklusif hari
    const salesmanId = (req.query.salesmanId as string) || undefined;

    const [visits, orders, totalOutlets] = await Promise.all([
      prisma.visitPlan.findMany({ where: { planDate: { gte: from, lt: to }, salesmanId }, include: { salesman: { select: { name: true } } } }),
      prisma.salesOrder.findMany({ where: { date: { gte: from, lt: to }, salesmanId: salesmanId ?? { not: null } }, select: { salesmanId: true, customerId: true, date: true, total: true } }),
      prisma.customer.count({ where: { isActive: true } }),
    ]);

    const dayKey = (d: Date) => new Date(d).toISOString().slice(0, 10);
    const orderVal = new Map<string, number>(); // salesman|customer|date -> total nilai order
    for (const o of orders) {
      const k = `${o.salesmanId}|${o.customerId}|${dayKey(o.date)}`;
      orderVal.set(k, (orderVal.get(k) ?? 0) + Number(o.total));
    }

    type Agg = { name: string; planned: number; tc: number; ec: number; ecValue: number; outlets: Set<string> };
    const bySm = new Map<string, Agg>();
    const coverageOutlets = new Set<string>();
    for (const v of visits) {
      const a = bySm.get(v.salesmanId) ?? { name: v.salesman?.name ?? "-", planned: 0, tc: 0, ec: 0, ecValue: 0, outlets: new Set<string>() };
      a.planned++;
      if (v.checkInAt) {
        a.tc++;
        a.outlets.add(v.customerId);
        coverageOutlets.add(v.customerId);
        const val = orderVal.get(`${v.salesmanId}|${v.customerId}|${dayKey(v.planDate)}`);
        if (val) { a.ec++; a.ecValue += val; }
      }
      bySm.set(v.salesmanId, a);
    }

    const mk = (a: Agg) => ({
      name: a.name, planned: a.planned, totalCall: a.tc, effectiveCall: a.ec,
      callRate: a.planned ? Math.round((a.tc / a.planned) * 100) : 0,
      strikeRate: a.tc ? Math.round((a.ec / a.tc) * 100) : 0,
      dropSize: a.ec ? Math.round(a.ecValue / a.ec) : 0,
      outletsVisited: a.outlets.size,
    });
    const perSalesman = [...bySm.values()].map(mk).sort((x, y) => y.totalCall - x.totalCall);
    const sum = (f: (a: Agg) => number) => [...bySm.values()].reduce((s, a) => s + f(a), 0);
    const TC = sum((a) => a.tc), EC = sum((a) => a.ec), PLANNED = sum((a) => a.planned), ECVAL = sum((a) => a.ecValue);

    ok(res, {
      period: { from: dayKey(from), to: dayKey(toRaw) },
      planned: PLANNED, totalCall: TC, effectiveCall: EC,
      callRate: PLANNED ? Math.round((TC / PLANNED) * 100) : 0,
      strikeRate: TC ? Math.round((EC / TC) * 100) : 0,
      dropSize: EC ? Math.round(ECVAL / EC) : 0,
      coverage: totalOutlets ? Math.round((coverageOutlets.size / totalOutlets) * 100) : 0,
      outletsVisited: coverageOutlets.size, totalOutlets,
      perSalesman,
    });
  }),
);

// ═════════ Cek Stok Outlet (shelf stock) ═════════
router.get(
  "/plans/:id/stock-check",
  asyncHandler(async (req, res) => {
    const rows = await prisma.visitStockCheck.findMany({ where: { visitPlanId: req.params.id }, include: { product: { select: { name: true, sku: true } } } });
    ok(res, rows);
  }),
);
router.post(
  "/plans/:id/stock-check",
  requirePermission("sales.write"),
  asyncHandler(async (req, res) => {
    const items = z.array(z.object({ productId: z.string().min(1), qty: z.coerce.number().min(0) })).parse(req.body.items);
    await prisma.$transaction([
      prisma.visitStockCheck.deleteMany({ where: { visitPlanId: req.params.id } }),
      ...items.map((it) => prisma.visitStockCheck.create({ data: { visitPlanId: req.params.id, productId: it.productId, qty: it.qty } })),
    ]);
    ok(res, { saved: items.length });
  }),
);

// Saran reorder dari cek stok terakhir + target stok outlet (par level).
router.get(
  "/customers/:id/stock-suggestion",
  asyncHandler(async (req, res) => {
    const [checks, targets] = await Promise.all([
      prisma.visitStockCheck.findMany({
        where: { visitPlan: { customerId: req.params.id } },
        include: { product: { select: { name: true, sku: true, salePrice: true, minStock: true } } },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      prisma.outletStockTarget.findMany({ where: { customerId: req.params.id } }),
    ]);
    const targetMap = new Map(targets.map((t) => [t.productId, Number(t.targetQty)]));
    const seen = new Set<string>();
    const out: any[] = [];
    for (const c of checks) {
      if (seen.has(c.productId)) continue;
      seen.add(c.productId);
      const lastQty = Number(c.qty);
      const target = targetMap.get(c.productId) ?? null;
      // Saran qty = (target - stok rak) bila ada target; jika tidak, isi minimal saat stok rendah.
      const suggestedQty = target != null ? Math.max(0, target - lastQty) : (lastQty <= Number(c.product.minStock) ? Math.max(1, Number(c.product.minStock) - lastQty) : 0);
      out.push({ productId: c.productId, name: c.product.name, sku: c.product.sku, lastQty, target, suggestedQty, salePrice: Number(c.product.salePrice), low: target != null ? lastQty < target : lastQty <= Number(c.product.minStock), checkedAt: c.createdAt });
    }
    ok(res, out);
  }),
);

// Target stok (par level) per outlet — dasar saran reorder.
router.get(
  "/customers/:id/targets",
  asyncHandler(async (req, res) => {
    const rows = await prisma.outletStockTarget.findMany({ where: { customerId: req.params.id }, include: { product: { select: { name: true, sku: true } } }, orderBy: { createdAt: "asc" } });
    ok(res, rows);
  }),
);
router.put(
  "/customers/:id/targets",
  requirePermission("sfa.plan.write"),
  asyncHandler(async (req, res) => {
    const { productId, targetQty } = z.object({ productId: z.string().min(1), targetQty: z.coerce.number().min(0) }).parse(req.body);
    const row = await prisma.outletStockTarget.upsert({
      where: { customerId_productId: { customerId: req.params.id, productId } },
      create: { customerId: req.params.id, productId, targetQty },
      update: { targetQty },
    });
    ok(res, row);
  }),
);
router.delete(
  "/targets/:id",
  requirePermission("sfa.plan.write"),
  asyncHandler(async (req, res) => {
    await prisma.outletStockTarget.delete({ where: { id: req.params.id } });
    ok(res, {});
  }),
);

// ═════════ Penagihan (Collection) lapangan ═════════
// Faktur outstanding milik outlet.
router.get(
  "/customers/:id/invoices",
  asyncHandler(async (req, res) => {
    const rows = await prisma.invoice.findMany({
      where: { customerId: req.params.id, status: { not: "PAID" } },
      orderBy: { date: "asc" },
    });
    ok(res, rows.map((i) => ({ id: i.id, number: i.number, date: i.date, dueDate: i.dueDate, total: i.total, paidAmount: i.paidAmount, creditedAmount: i.creditedAmount, outstanding: Number(i.total) - Number(i.paidAmount) - Number(i.creditedAmount), status: i.status })));
  }),
);
// Catat penerimaan pembayaran: Dr Kas / Cr Piutang + rekam SfaCollection.
router.post(
  "/collections",
  requirePermission("sales.write"),
  asyncHandler(async (req, res) => {
    const input = z.object({ invoiceId: z.string().min(1), amount: z.coerce.number().positive(), method: z.enum(["CASH", "TRANSFER", "GIRO"]).default("CASH"), visitPlanId: z.string().optional() }).parse(req.body);
    const inv = await prisma.invoice.findUnique({ where: { id: input.invoiceId } });
    if (!inv) throw ApiError.notFound("Faktur tidak ditemukan");
    const outstanding = Number(inv.total) - Number(inv.paidAmount) - Number(inv.creditedAmount);
    if (input.amount > outstanding + 0.01) throw ApiError.badRequest(`Nominal melebihi sisa tagihan (Rp ${outstanding.toLocaleString("id-ID")})`);
    const own = ownSalesman(req);
    // Tunai → ditahan di "Kas di Tangan Salesman" sampai disetor; transfer/giro → langsung ke kas/bank.
    const debitAcc = input.method === "CASH" ? ACC.CASH_SALESMAN : ACC.CASH;
    const result = await prisma.$transaction(async (tx) => {
      if (input.method === "CASH") await ensureAccount(tx, ACC.CASH_SALESMAN, "Kas di Tangan Salesman", "ASSET");
      const paid = Number(inv.paidAmount) + input.amount;
      const status = paid >= Number(inv.total) - Number(inv.creditedAmount) ? "PAID" : "PARTIAL";
      await tx.invoice.update({ where: { id: inv.id }, data: { paidAmount: paid, status } });
      await postJournal(tx, {
        memo: `Penagihan lapangan ${inv.number} (${input.method})`,
        refType: "AR_PAYMENT", refId: inv.id,
        lines: [{ accountCode: debitAcc, debit: input.amount }, { accountCode: ACC.AR, credit: input.amount }],
      });
      return tx.sfaCollection.create({ data: { invoiceId: inv.id, customerId: inv.customerId, salesmanId: own, visitPlanId: input.visitPlanId, amount: input.amount, method: input.method, collectedById: req.user?.sub } });
    });
    await audit({ userId: req.user?.sub, action: "COLLECT", entity: "Invoice", entityId: inv.id, after: { amount: input.amount }, ip: req.ip });
    ok(res, result);
  }),
);

// ═════════ Absen Mulai/Akhir Kerja + Setoran ═════════
function today0() { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
router.get(
  "/workday/today",
  asyncHandler(async (req, res) => {
    const own = ownSalesman(req) ?? (req.query.salesmanId as string | undefined);
    if (!own) return ok(res, null);
    const s = await prisma.workSession.findUnique({ where: { salesmanId_workDate: { salesmanId: own, workDate: today0() } } });
    ok(res, s);
  }),
);
router.post(
  "/workday/start",
  asyncHandler(async (req, res) => {
    const own = ownSalesman(req);
    if (!own || own === "__none__") throw ApiError.badRequest("Akun salesman belum ter-link data salesman");
    const { lat, lng } = z.object({ lat: z.coerce.number().optional(), lng: z.coerce.number().optional() }).parse(req.body);
    const s = await prisma.workSession.upsert({
      where: { salesmanId_workDate: { salesmanId: own, workDate: today0() } },
      create: { salesmanId: own, workDate: today0(), startAt: new Date(), startLat: lat, startLng: lng },
      update: {},
    });
    ok(res, s);
  }),
);
router.post(
  "/workday/end",
  asyncHandler(async (req, res) => {
    const own = ownSalesman(req);
    if (!own || own === "__none__") throw ApiError.badRequest("Akun salesman belum ter-link data salesman");
    const { lat, lng, depositAmount, note } = z.object({ lat: z.coerce.number().optional(), lng: z.coerce.number().optional(), depositAmount: z.coerce.number().min(0).default(0), note: z.string().optional() }).parse(req.body);
    const prev = await prisma.workSession.findUnique({ where: { salesmanId_workDate: { salesmanId: own, workDate: today0() } } });
    const s = await prisma.$transaction(async (tx) => {
      const sess = await tx.workSession.upsert({
        where: { salesmanId_workDate: { salesmanId: own, workDate: today0() } },
        create: { salesmanId: own, workDate: today0(), endAt: new Date(), endLat: lat, endLng: lng, depositAmount, note },
        update: { endAt: new Date(), endLat: lat, endLng: lng, depositAmount, note },
      });
      // Setoran memindahkan uang dari Kas Salesman ke Kas/Bank — jurnal hanya pada penyetoran pertama.
      const delta = depositAmount - Number(prev?.depositAmount ?? 0);
      if (delta > 0) {
        await ensureAccount(tx, ACC.CASH_SALESMAN, "Kas di Tangan Salesman", "ASSET");
        await postJournal(tx, {
          memo: `Setoran kas salesman ${sess.id}`,
          refType: "CASH_DEPOSIT", refId: sess.id,
          lines: [{ accountCode: ACC.CASH, debit: delta }, { accountCode: ACC.CASH_SALESMAN, credit: delta }],
        });
      }
      return sess;
    });
    ok(res, s);
  }),
);

// ═════════ Rekap Setoran Kas Harian (kasir) ═════════
// Per salesman: total tagih (collection) vs total setor (deposit) vs selisih.
router.get(
  "/cash-recon",
  requirePermission("reports.read"),
  asyncHandler(async (req, res) => {
    const r = dayRange(req.query.date as string | undefined);
    const [cols, sessions] = await Promise.all([
      prisma.sfaCollection.findMany({ where: { createdAt: { gte: r.gte, lt: r.lt }, method: "CASH" } }), // hanya tunai yang perlu disetor fisik
      prisma.workSession.findMany({ where: { workDate: { gte: r.gte, lt: r.lt } }, include: { salesman: { select: { name: true } } } }),
    ]);
    const agg = new Map<string, { name: string; collection: number; deposit: number; sessions: number }>();
    const ensure = (id: string, name = "-") => { if (!agg.has(id)) agg.set(id, { name, collection: 0, deposit: 0, sessions: 0 }); return agg.get(id)!; };
    for (const s of sessions) { const a = ensure(s.salesmanId, s.salesman?.name ?? "-"); a.deposit += Number(s.depositAmount); a.sessions++; }
    const missing = [...new Set(cols.map((c) => c.salesmanId).filter((x): x is string => !!x && !agg.has(x)))];
    if (missing.length) {
      const sm = await prisma.salesman.findMany({ where: { id: { in: missing } }, select: { id: true, name: true } });
      for (const m of sm) ensure(m.id, m.name);
    }
    for (const c of cols) { if (c.salesmanId) ensure(c.salesmanId).collection += Number(c.amount); }
    const rows = [...agg.entries()].map(([salesmanId, a]) => ({ salesmanId, name: a.name, collection: a.collection, deposit: a.deposit, variance: a.deposit - a.collection, sessions: a.sessions })).sort((x, y) => y.collection - x.collection);
    const tot = rows.reduce((s, r2) => ({ collection: s.collection + r2.collection, deposit: s.deposit + r2.deposit }), { collection: 0, deposit: 0 });
    ok(res, { date: r.gte.toISOString().slice(0, 10), rows, totalCollection: tot.collection, totalDeposit: tot.deposit, variance: tot.deposit - tot.collection });
  }),
);

export default router;
