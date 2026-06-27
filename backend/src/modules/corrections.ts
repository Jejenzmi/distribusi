import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { ok, asyncHandler, ApiError } from "../lib/http.js";
import { authenticate, requirePermission } from "../middleware/auth.js";
import { postJournal } from "../services/accounting.js";
import { audit } from "../lib/audit.js";

const router = Router();
router.use(authenticate);

// Daftar koreksi (semua status), terbaru dulu.
router.get(
  "/",
  asyncHandler(async (_req, res) => {
    const rows = await prisma.correction.findMany({
      orderBy: { requestedAt: "desc" },
      take: 100,
      include: { entry: { select: { number: true, memo: true } } },
    });
    ok(res, rows);
  }),
);

// Ajukan koreksi atas sebuah jurnal terposting (siapa saja yang login).
router.post(
  "/",
  asyncHandler(async (req, res) => {
    const { entryId, reason } = z.object({ entryId: z.string().min(1), reason: z.string().min(3) }).parse(req.body);
    const entry = await prisma.journalEntry.findUnique({ where: { id: entryId }, include: { corrections: true } });
    if (!entry) throw ApiError.notFound("Jurnal tidak ditemukan");
    if (entry.refType === "KOREKSI") throw ApiError.badRequest("Tidak bisa mengoreksi jurnal pembalik");
    if (entry.corrections.some((c) => c.status !== "REJECTED")) throw ApiError.badRequest("Jurnal ini sudah ada koreksi yang berjalan/disetujui");
    const row = await prisma.correction.create({ data: { entryId, reason, requestedBy: req.user?.sub } });
    await audit({ userId: req.user?.sub, action: "REQUEST", entity: "Correction", entityId: row.id, after: row, ip: req.ip });
    ok(res, row);
  }),
);

// SETUJUI koreksi (admin/atasan) → posting jurnal PEMBALIK (debit↔kredit dibalik).
router.post(
  "/:id/approve",
  requirePermission("finance.correction.approve"),
  asyncHandler(async (req, res) => {
    const cor = await prisma.correction.findUnique({ where: { id: req.params.id } });
    if (!cor) throw ApiError.notFound("Koreksi tidak ditemukan");
    if (cor.status !== "PENDING") throw ApiError.badRequest(`Koreksi sudah ${cor.status}`);

    const orig = await prisma.journalEntry.findUnique({ where: { id: cor.entryId }, include: { lines: { include: { account: true } } } });
    if (!orig) throw ApiError.notFound("Jurnal asal tidak ditemukan");

    const updated = await prisma.$transaction(async (tx) => {
      // Jurnal pembalik: tiap baris debit↔kredit ditukar (saldo GL kembali nol).
      const reversal = await postJournal(tx, {
        memo: `KOREKSI ${orig.number}: ${cor.reason}`,
        refType: "KOREKSI",
        refId: cor.id,
        lines: orig.lines.map((l) => ({ accountCode: l.account.code, debit: Number(l.credit), credit: Number(l.debit) })),
      });
      return tx.correction.update({
        where: { id: cor.id },
        data: { status: "APPROVED", approvedBy: req.user?.sub, approvedAt: new Date(), reversalEntryId: reversal.id },
      });
    });
    await audit({ userId: req.user?.sub, action: "APPROVE", entity: "Correction", entityId: cor.id, after: updated, ip: req.ip });
    ok(res, updated);
  }),
);

// TOLAK koreksi (admin/atasan).
router.post(
  "/:id/reject",
  requirePermission("finance.correction.approve"),
  asyncHandler(async (req, res) => {
    const note = z.object({ note: z.string().optional() }).parse(req.body).note;
    const cor = await prisma.correction.findUnique({ where: { id: req.params.id } });
    if (!cor) throw ApiError.notFound("Koreksi tidak ditemukan");
    if (cor.status !== "PENDING") throw ApiError.badRequest(`Koreksi sudah ${cor.status}`);
    const updated = await prisma.correction.update({ where: { id: cor.id }, data: { status: "REJECTED", approvedBy: req.user?.sub, approvedAt: new Date(), rejectNote: note } });
    await audit({ userId: req.user?.sub, action: "REJECT", entity: "Correction", entityId: cor.id, after: updated, ip: req.ip });
    ok(res, updated);
  }),
);

export default router;
