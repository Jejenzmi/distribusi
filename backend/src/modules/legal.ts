import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { ok, asyncHandler, ApiError } from "../lib/http.js";
import { audit } from "../lib/audit.js";

const router = Router();

const DAY = 86400000;

/** Early Warning System level from days-to-expiry. */
function ewsLevel(days: number): "EXPIRED" | "CRITICAL" | "WARNING" | "NOTICE" | "OK" {
  if (days < 0) return "EXPIRED";
  if (days <= 7) return "CRITICAL";
  if (days <= 30) return "WARNING";
  if (days <= 90) return "NOTICE";
  return "OK";
}

function decorate(d: any) {
  const days = Math.ceil((new Date(d.expiryDate).getTime() - Date.now()) / DAY);
  return { ...d, daysToExpiry: days, ewsLevel: ewsLevel(days) };
}

// ── List (with EWS), optional filter by level/type ──
router.get(
  "/documents",
  asyncHandler(async (req, res) => {
    const docType = req.query.docType as string | undefined;
    const rows = await prisma.legalDocument.findMany({
      where: { docType: docType || undefined, status: { not: "ARCHIVED" } },
      orderBy: { expiryDate: "asc" },
    });
    ok(res, rows.map(decorate));
  }),
);

// ── EWS feed: documents that need attention (≤ 90 days or expired) + summary ──
router.get(
  "/ews",
  asyncHandler(async (_req, res) => {
    const rows = (await prisma.legalDocument.findMany({ where: { status: { not: "ARCHIVED" } }, orderBy: { expiryDate: "asc" } })).map(decorate);
    const attention = rows.filter((r) => r.ewsLevel !== "OK");
    const summary = {
      expired: rows.filter((r) => r.ewsLevel === "EXPIRED").length,
      critical: rows.filter((r) => r.ewsLevel === "CRITICAL").length,
      warning: rows.filter((r) => r.ewsLevel === "WARNING").length,
      notice: rows.filter((r) => r.ewsLevel === "NOTICE").length,
      total: rows.length,
    };
    ok(res, attention, summary);
  }),
);

const docSchema = z.object({
  title: z.string().min(1),
  docType: z.enum(["IZIN_USAHA", "KONTRAK_MITRA", "SERTIFIKAT", "LEGALITAS", "LAINNYA"]),
  entity: z.string().min(1),
  number: z.string().optional(),
  issuer: z.string().optional(),
  issuedDate: z.coerce.date().optional(),
  expiryDate: z.coerce.date(),
  note: z.string().optional(),
});

router.post(
  "/documents",
  asyncHandler(async (req, res) => {
    const data = docSchema.parse(req.body);
    const row = await prisma.legalDocument.create({ data });
    await audit({ userId: req.user?.sub, action: "CREATE", entity: "LegalDocument", entityId: row.id, after: row, ip: req.ip });
    res.status(201);
    ok(res, decorate(row));
  }),
);

router.put(
  "/documents/:id",
  asyncHandler(async (req, res) => {
    const data = docSchema.partial().parse(req.body);
    const row = await prisma.legalDocument.update({ where: { id: req.params.id }, data });
    await audit({ userId: req.user?.sub, action: "UPDATE", entity: "LegalDocument", entityId: row.id, after: row, ip: req.ip });
    ok(res, decorate(row));
  }),
);

// ── Renew: perpanjang masa berlaku ──
router.post(
  "/documents/:id/renew",
  asyncHandler(async (req, res) => {
    const { expiryDate, number } = z.object({ expiryDate: z.coerce.date(), number: z.string().optional() }).parse(req.body);
    const doc = await prisma.legalDocument.findUnique({ where: { id: req.params.id } });
    if (!doc) throw ApiError.notFound("Dokumen tidak ditemukan");
    if (expiryDate.getTime() <= new Date(doc.expiryDate).getTime()) {
      throw ApiError.badRequest("Tanggal perpanjangan harus setelah masa berlaku saat ini");
    }
    const row = await prisma.legalDocument.update({
      where: { id: doc.id },
      data: { expiryDate, number: number ?? doc.number, issuedDate: new Date() },
    });
    await audit({ userId: req.user?.sub, action: "RENEW", entity: "LegalDocument", entityId: row.id, after: row, ip: req.ip });
    ok(res, decorate(row));
  }),
);

export default router;
