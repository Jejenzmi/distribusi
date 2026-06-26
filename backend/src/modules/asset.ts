import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { ok, asyncHandler, ApiError } from "../lib/http.js";
import { nextDocNumber } from "../lib/sequence.js";
import { postJournal, ACC } from "../services/accounting.js";
import { audit } from "../lib/audit.js";

const router = Router();

const periodOf = (d: Date) => d.toISOString().slice(0, 7); // YYYY-MM
function addMonth(period: string): string {
  const [y, m] = period.split("-").map(Number);
  const date = new Date(y, m, 1); // m is 1-based → next month
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}
/** Inclusive list of YYYY-MM from start..end (empty if start > end). */
function monthRange(start: string, end: string): string[] {
  const out: string[] = [];
  let cur = start;
  while (cur <= end && out.length < 240) {
    out.push(cur);
    cur = addMonth(cur);
  }
  return out;
}

function view(a: any) {
  const cost = Number(a.acquisitionCost);
  const accum = Number(a.accumulatedDepreciation);
  return { ...a, bookValue: cost - accum, depreciable: cost - Number(a.salvageValue) };
}

// ── List ──
router.get(
  "/",
  asyncHandler(async (_req, res) => {
    const rows = await prisma.fixedAsset.findMany({ orderBy: { code: "asc" } });
    ok(res, rows.map(view));
  }),
);

router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const a = await prisma.fixedAsset.findUnique({
      where: { id: req.params.id },
      include: { depreciations: { orderBy: { period: "asc" } }, maintenances: { orderBy: { scheduledDate: "desc" } } },
    });
    if (!a) throw ApiError.notFound("Aset tidak ditemukan");
    ok(res, view(a));
  }),
);

// ── Create ──
const createSchema = z.object({
  code: z.string().min(1),
  name: z.string().min(1),
  category: z.string().optional(),
  acquisitionDate: z.coerce.date(),
  acquisitionCost: z.coerce.number().positive(),
  salvageValue: z.coerce.number().nonnegative().default(0),
  usefulLifeMonths: z.coerce.number().int().positive(),
  postAcquisition: z.boolean().default(false),
});
router.post(
  "/",
  asyncHandler(async (req, res) => {
    const { postAcquisition, ...data } = createSchema.parse(req.body);
    const asset = await prisma.$transaction(async (tx) => {
      const a = await tx.fixedAsset.create({ data });
      if (postAcquisition) {
        await postJournal(tx, {
          memo: `Akuisisi aset ${a.code}`,
          refType: "ASSET",
          refId: a.id,
          lines: [
            { accountCode: ACC.FIXED_ASSET, debit: data.acquisitionCost },
            { accountCode: ACC.CASH, credit: data.acquisitionCost },
          ],
        });
      }
      return a;
    });
    await audit({ userId: req.user?.sub, action: "CREATE", entity: "FixedAsset", entityId: asset.id, after: asset, ip: req.ip });
    res.status(201);
    ok(res, view(asset));
  }),
);

/**
 * Run straight-line depreciation up to `period` (catch-up all missing months).
 * Per asset posts one journal for the run total: Dr Beban Penyusutan, Cr Akumulasi Penyusutan.
 */
router.post(
  "/depreciate",
  asyncHandler(async (req, res) => {
    const period = z.object({ period: z.string().regex(/^\d{4}-\d{2}$/) }).parse(req.body).period;
    const assets = await prisma.fixedAsset.findMany({ where: { status: "ACTIVE" } });

    const results: { code: string; months: number; amount: number }[] = [];
    let grandTotal = 0;

    for (const a of assets) {
      const cost = Number(a.acquisitionCost);
      const salvage = Number(a.salvageValue);
      const monthly = (cost - salvage) / a.usefulLifeMonths;
      let remaining = cost - salvage - Number(a.accumulatedDepreciation);
      if (remaining <= 0.001) continue;

      const acqPeriod = periodOf(new Date(a.acquisitionDate));
      const start = a.lastDepreciationPeriod ? addMonth(a.lastDepreciationPeriod) : acqPeriod;
      const months = monthRange(start > acqPeriod ? start : acqPeriod, period).filter((m) => m >= acqPeriod);
      if (months.length === 0) continue;

      let runTotal = 0;
      let lastProcessed = a.lastDepreciationPeriod;
      await prisma.$transaction(async (tx) => {
        let accum = Number(a.accumulatedDepreciation);
        for (const m of months) {
          if (remaining <= 0.001) break;
          const amount = Math.min(monthly, remaining);
          accum += amount;
          remaining -= amount;
          runTotal += amount;
          lastProcessed = m;
          await tx.depreciationEntry.create({
            data: { assetId: a.id, period: m, amount, bookValueAfter: cost - accum },
          });
        }
        if (runTotal > 0) {
          await tx.fixedAsset.update({
            where: { id: a.id },
            data: { accumulatedDepreciation: accum, lastDepreciationPeriod: lastProcessed },
          });
          await postJournal(tx, {
            memo: `Penyusutan ${a.code} s/d ${period} (${months.length} bln)`,
            refType: "DEPRECIATION",
            refId: a.id,
            lines: [
              { accountCode: ACC.DEP_EXPENSE, debit: runTotal },
              { accountCode: ACC.ACCUM_DEP, credit: runTotal },
            ],
          });
        }
      });

      if (runTotal > 0) {
        results.push({ code: a.code, months: months.length, amount: Math.round(runTotal) });
        grandTotal += runTotal;
      }
    }
    await audit({ userId: req.user?.sub, action: "DEPRECIATE", entity: "FixedAsset", entityId: period, after: { period, grandTotal }, ip: req.ip });
    ok(res, { period, processed: results.length, totalDepreciation: Math.round(grandTotal), details: results });
  }),
);

// ── Dispose ──
router.post(
  "/:id/dispose",
  asyncHandler(async (req, res) => {
    const proceeds = z.object({ proceeds: z.coerce.number().nonnegative().default(0) }).parse(req.body).proceeds;
    const result = await prisma.$transaction(async (tx) => {
      const a = await tx.fixedAsset.findUnique({ where: { id: req.params.id } });
      if (!a) throw ApiError.notFound("Aset tidak ditemukan");
      if (a.status !== "ACTIVE") throw ApiError.badRequest("Aset sudah dilepas");
      const cost = Number(a.acquisitionCost);
      const accum = Number(a.accumulatedDepreciation);
      const bookValue = cost - accum;
      const gainLoss = proceeds - bookValue; // >0 untung, <0 rugi

      const lines: { accountCode: string; debit?: number; credit?: number }[] = [
        { accountCode: ACC.ACCUM_DEP, debit: accum },
        { accountCode: ACC.FIXED_ASSET, credit: cost },
      ];
      if (proceeds > 0) lines.push({ accountCode: ACC.CASH, debit: proceeds });
      if (gainLoss < 0) lines.push({ accountCode: ACC.OPEX, debit: -gainLoss }); // rugi
      if (gainLoss > 0) lines.push({ accountCode: ACC.OPEX, credit: gainLoss }); // untung (kontra-beban)
      await postJournal(tx, { memo: `Pelepasan aset ${a.code}`, refType: "ASSET_DISPOSAL", refId: a.id, lines });

      return tx.fixedAsset.update({ where: { id: a.id }, data: { status: "DISPOSED", disposedAt: new Date() } });
    });
    await audit({ userId: req.user?.sub, action: "DISPOSE", entity: "FixedAsset", entityId: result.id, after: result, ip: req.ip });
    ok(res, view(result));
  }),
);

// ── Maintenance schedule ──
const maintSchema = z.object({ scheduledDate: z.coerce.date(), description: z.string().min(1) });
router.post(
  "/:id/maintenance",
  asyncHandler(async (req, res) => {
    const input = maintSchema.parse(req.body);
    const a = await prisma.fixedAsset.findUnique({ where: { id: req.params.id } });
    if (!a) throw ApiError.notFound("Aset tidak ditemukan");
    const m = await prisma.assetMaintenance.create({ data: { assetId: a.id, ...input } });
    await audit({ userId: req.user?.sub, action: "SCHEDULE_MAINT", entity: "AssetMaintenance", entityId: m.id, ip: req.ip });
    res.status(201);
    ok(res, m);
  }),
);

router.post(
  "/maintenance/:mid/complete",
  asyncHandler(async (req, res) => {
    const cost = z.object({ cost: z.coerce.number().nonnegative().default(0) }).parse(req.body).cost;
    const m = await prisma.$transaction(async (tx) => {
      const maint = await tx.assetMaintenance.findUnique({ where: { id: req.params.mid }, include: { asset: true } });
      if (!maint) throw ApiError.notFound("Jadwal perawatan tidak ditemukan");
      if (maint.status === "DONE") throw ApiError.badRequest("Sudah selesai");
      if (cost > 0) {
        await postJournal(tx, {
          memo: `Perawatan aset ${maint.asset.code}`,
          refType: "MAINTENANCE",
          refId: maint.id,
          lines: [
            { accountCode: ACC.OPEX, debit: cost },
            { accountCode: ACC.CASH, credit: cost },
          ],
        });
      }
      return tx.assetMaintenance.update({ where: { id: maint.id }, data: { status: "DONE", doneDate: new Date(), cost } });
    });
    await audit({ userId: req.user?.sub, action: "COMPLETE_MAINT", entity: "AssetMaintenance", entityId: m.id, ip: req.ip });
    ok(res, m);
  }),
);

// ── Upcoming maintenance (EWS) ──
router.get(
  "/maintenance/upcoming",
  asyncHandler(async (_req, res) => {
    const rows = await prisma.assetMaintenance.findMany({
      where: { status: "SCHEDULED" },
      include: { asset: { select: { code: true, name: true } } },
      orderBy: { scheduledDate: "asc" },
      take: 50,
    });
    ok(res, rows);
  }),
);

export default router;
