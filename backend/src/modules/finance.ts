import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { ok, asyncHandler, ApiError } from "../lib/http.js";
import { crudRouter } from "../lib/crud.js";
import { postJournal } from "../services/accounting.js";
import { audit } from "../lib/audit.js";

const router = Router();

// ── Chart of Accounts ──
router.use(
  "/accounts",
  crudRouter({
    model: "account",
    entity: "Account",
    searchFields: ["code", "name"],
    orderBy: { code: "asc" },
    createSchema: z.object({
      code: z.string().min(1),
      name: z.string().min(1),
      type: z.enum(["ASSET", "LIABILITY", "EQUITY", "REVENUE", "EXPENSE"]),
    }),
    updateSchema: z.object({ name: z.string().min(1).optional(), isActive: z.boolean().optional() }),
  }),
);

// ── Journals (list + manual entry) ──
router.get(
  "/journals",
  asyncHandler(async (req, res) => {
    const rows = await prisma.journalEntry.findMany({
      include: { lines: { include: { account: true } } },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    ok(res, rows);
  }),
);

const manualSchema = z.object({
  memo: z.string().min(1),
  lines: z
    .array(
      z.object({
        accountCode: z.string().min(1),
        debit: z.coerce.number().nonnegative().default(0),
        credit: z.coerce.number().nonnegative().default(0),
      }),
    )
    .min(2),
});

router.post(
  "/journals",
  asyncHandler(async (req, res) => {
    const input = manualSchema.parse(req.body);
    const entry = await prisma.$transaction((tx) =>
      postJournal(tx, { memo: input.memo, refType: "MANUAL", refId: "manual", lines: input.lines }),
    );
    await audit({ userId: req.user?.sub, action: "CREATE", entity: "JournalEntry", entityId: entry.id, after: entry, ip: req.ip });
    res.status(201);
    ok(res, entry);
  }),
);

// ── AR invoices + payment ──
router.get(
  "/invoices",
  asyncHandler(async (_req, res) => {
    const rows = await prisma.invoice.findMany({
      include: { customer: true },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    ok(res, rows);
  }),
);

router.post(
  "/invoices/:id/pay",
  asyncHandler(async (req, res) => {
    const amount = z.object({ amount: z.coerce.number().positive() }).parse(req.body).amount;
    const inv = await prisma.invoice.findUnique({ where: { id: req.params.id } });
    if (!inv) throw ApiError.notFound("Invoice not found");
    const paid = Number(inv.paidAmount) + amount;
    const status = paid >= Number(inv.total) ? "PAID" : "PARTIAL";
    const updated = await prisma.invoice.update({ where: { id: inv.id }, data: { paidAmount: paid, status } });
    await audit({ userId: req.user?.sub, action: "PAY", entity: "Invoice", entityId: inv.id, after: updated, ip: req.ip });
    ok(res, updated);
  }),
);

// ── AP bills ──
router.get(
  "/bills",
  asyncHandler(async (_req, res) => {
    const rows = await prisma.bill.findMany({ include: { vendor: true }, orderBy: { createdAt: "desc" }, take: 100 });
    ok(res, rows);
  }),
);

// ── General ledger / trial balance ──
router.get(
  "/ledger",
  asyncHandler(async (_req, res) => {
    const accounts = await prisma.account.findMany({
      include: { lines: true },
      orderBy: { code: "asc" },
    });
    const data = accounts.map((a) => {
      const debit = a.lines.reduce((s, l) => s + Number(l.debit), 0);
      const credit = a.lines.reduce((s, l) => s + Number(l.credit), 0);
      return { id: a.id, code: a.code, name: a.name, type: a.type, debit, credit, balance: debit - credit };
    });
    ok(res, data);
  }),
);

export default router;
