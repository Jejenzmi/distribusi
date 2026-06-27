import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { ok, asyncHandler, ApiError } from "../lib/http.js";
import { audit } from "../lib/audit.js";

const router = Router();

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

export default router;
