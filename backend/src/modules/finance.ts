import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { ok, asyncHandler, ApiError } from "../lib/http.js";
import { branchWarehouseIds } from "../lib/scope.js";
import { crudRouter } from "../lib/crud.js";
import { postJournal, ACC, ensureAccount } from "../services/accounting.js";
import { audit } from "../lib/audit.js";

const router = Router();

// ── Chart of Accounts: buat akun dengan KODE OTOMATIS sesuai tipe ──
const ACC_PREFIX: Record<string, string> = { ASSET: "1", LIABILITY: "2", EQUITY: "3", REVENUE: "4", EXPENSE: "6" };
router.post(
  "/accounts",
  asyncHandler(async (req, res) => {
    const input = z.object({
      name: z.string().min(1),
      type: z.enum(["ASSET", "LIABILITY", "EQUITY", "REVENUE", "EXPENSE"]),
      code: z.string().optional(), // boleh kosong → otomatis
    }).parse(req.body);

    let code = input.code?.trim();
    if (!code) {
      const prefix = ACC_PREFIX[input.type];
      const existing = await prisma.account.findMany({ where: { code: { startsWith: `${prefix}-` } }, select: { code: true } });
      let max = 0;
      for (const a of existing) { const n = parseInt(a.code.split("-")[1] ?? "0", 10); if (!isNaN(n) && n > max) max = n; }
      let next = (max >= 1000 ? max : 900) + 100; // mulai prefix-1000, naik 100
      while (await prisma.account.findUnique({ where: { code: `${prefix}-${next}` } })) next += 100;
      code = `${prefix}-${next}`;
    } else if (await prisma.account.findUnique({ where: { code } })) {
      throw ApiError.badRequest("Kode akun sudah dipakai");
    }
    const acc = await prisma.account.create({ data: { code, name: input.name, type: input.type } });
    await audit({ userId: req.user?.sub, action: "CREATE", entity: "Account", entityId: acc.id, after: acc, ip: req.ip });
    res.status(201);
    ok(res, acc);
  }),
);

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
  asyncHandler(async (req, res) => {
    const bIds = await branchWarehouseIds(req);
    const rows = await prisma.invoice.findMany({
      where: bIds ? { salesOrder: { warehouseId: { in: bIds } } } : {},
      include: { customer: true },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    ok(res, rows);
  }),
);

// Detail faktur (utk cetak): item dari sales order + pelanggan + salesman.
router.get(
  "/invoices/:id",
  asyncHandler(async (req, res) => {
    const inv = await prisma.invoice.findUnique({
      where: { id: req.params.id },
      include: { customer: true, salesOrder: { include: { items: { include: { product: true } }, salesman: { select: { name: true } } } } },
    });
    if (!inv) throw ApiError.notFound("Faktur tidak ditemukan");
    ok(res, inv);
  }),
);

router.post(
  "/invoices/:id/pay",
  asyncHandler(async (req, res) => {
    const { amount, pphAmount } = z.object({ amount: z.coerce.number().positive(), pphAmount: z.coerce.number().min(0).default(0) }).parse(req.body);
    const inv = await prisma.invoice.findUnique({ where: { id: req.params.id } });
    if (!inv) throw ApiError.notFound("Invoice not found");
    if (pphAmount >= amount) throw ApiError.badRequest("PPh tidak boleh ≥ nominal");
    const paid = Number(inv.paidAmount) + amount; // AR lunas penuh (kas + kredit pajak)
    const status = paid >= Number(inv.total) ? "PAID" : "PARTIAL";
    const updated = await prisma.$transaction(async (tx) => {
      const u = await tx.invoice.update({ where: { id: inv.id }, data: { paidAmount: paid, status } });
      // Penerimaan piutang: Dr Kas (neto) + Dr PPh23 Dibayar Dimuka (dipotong pelanggan) / Cr Piutang.
      if (pphAmount > 0) await ensureAccount(tx, ACC.WHT_PREPAID, "PPh 23 Dibayar Dimuka", "ASSET");
      const lines: any[] = [{ accountCode: ACC.CASH, debit: amount - pphAmount }, { accountCode: ACC.AR, credit: amount }];
      if (pphAmount > 0) lines.splice(1, 0, { accountCode: ACC.WHT_PREPAID, debit: pphAmount });
      await postJournal(tx, { memo: `Pembayaran piutang ${inv.number}${pphAmount > 0 ? " (dipotong PPh23)" : ""}`, refType: "AR_PAYMENT", refId: inv.id, lines });
      return u;
    });
    await audit({ userId: req.user?.sub, action: "PAY", entity: "Invoice", entityId: inv.id, after: updated, ip: req.ip });
    ok(res, updated);
  }),
);

// ── AP bills ──
router.get(
  "/bills",
  asyncHandler(async (req, res) => {
    const bIds = await branchWarehouseIds(req);
    const rows = await prisma.bill.findMany({ where: bIds ? { purchaseOrder: { warehouseId: { in: bIds } } } : {}, include: { vendor: true }, orderBy: { createdAt: "desc" }, take: 100 });
    ok(res, rows);
  }),
);

// ── Bayar Hutang (AP payment) ke vendor: Dr Hutang Usaha / Cr Kas ──
router.post(
  "/bills/:id/pay",
  asyncHandler(async (req, res) => {
    const { amount, pphAmount } = z.object({ amount: z.coerce.number().positive(), pphAmount: z.coerce.number().min(0).default(0) }).parse(req.body);
    const bill = await prisma.bill.findUnique({ where: { id: req.params.id }, include: { vendor: true } });
    if (!bill) throw ApiError.notFound("Tagihan tidak ditemukan");
    if (pphAmount >= amount) throw ApiError.badRequest("PPh tidak boleh ≥ nominal");
    const outstanding = Number(bill.total) - Number(bill.paidAmount) - Number(bill.debitedAmount);
    if (amount > outstanding + 0.001) throw ApiError.badRequest(`Melebihi sisa hutang (Rp ${outstanding.toLocaleString("id-ID")})`);
    const paid = Number(bill.paidAmount) + amount;
    const status = paid + Number(bill.debitedAmount) >= Number(bill.total) - 0.001 ? "PAID" : "PARTIAL";
    const updated = await prisma.$transaction(async (tx) => {
      const u = await tx.bill.update({ where: { id: bill.id }, data: { paidAmount: paid, status } });
      // Dr Hutang (penuh) / Cr Kas (neto) + Cr Hutang PPh23 (dipotong dari vendor jasa).
      if (pphAmount > 0) await ensureAccount(tx, ACC.WHT_PAYABLE, "Hutang PPh 23", "LIABILITY");
      const lines: any[] = [{ accountCode: ACC.AP, debit: amount }, { accountCode: ACC.CASH, credit: amount - pphAmount }];
      if (pphAmount > 0) lines.push({ accountCode: ACC.WHT_PAYABLE, credit: pphAmount });
      await postJournal(tx, { memo: `Pembayaran hutang ${bill.number} ke ${bill.vendor.name}${pphAmount > 0 ? " (potong PPh23)" : ""}`, refType: "AP_PAYMENT", refId: bill.id, lines });
      return u;
    });
    await audit({ userId: req.user?.sub, action: "PAY", entity: "Bill", entityId: bill.id, after: updated, ip: req.ip });
    ok(res, updated);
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

// Helper: rentang bulan dari "YYYY-MM"
function monthRange(period?: string) {
  if (!period || !/^\d{4}-\d{2}$/.test(period)) return undefined;
  const [y, m] = period.split("-").map(Number);
  return { gte: new Date(y, m - 1, 1), lt: new Date(y, m, 1) };
}

// ── Laporan Laba-Rugi (Income Statement) untuk satu periode ──
router.get(
  "/income-statement",
  asyncHandler(async (req, res) => {
    const range = monthRange(req.query.period as string);
    const lines = await prisma.journalLine.findMany({
      where: range ? { entry: { date: { gte: range.gte, lt: range.lt } } } : {},
      include: { account: true },
    });
    const agg = new Map<string, { code: string; name: string; type: string; amount: number }>();
    for (const l of lines) {
      const a = l.account;
      if (a.type !== "REVENUE" && a.type !== "EXPENSE") continue;
      const e = agg.get(a.id) ?? { code: a.code, name: a.name, type: a.type, amount: 0 };
      // Pendapatan normal kredit; beban normal debit.
      e.amount += a.type === "REVENUE" ? Number(l.credit) - Number(l.debit) : Number(l.debit) - Number(l.credit);
      agg.set(a.id, e);
    }
    const rows = [...agg.values()].filter((r) => Math.abs(r.amount) > 0.001);
    const revenue = rows.filter((r) => r.type === "REVENUE").sort((a, b) => a.code.localeCompare(b.code));
    const expense = rows.filter((r) => r.type === "EXPENSE").sort((a, b) => a.code.localeCompare(b.code));
    const totalRevenue = revenue.reduce((s, r) => s + r.amount, 0);
    const totalExpense = expense.reduce((s, r) => s + r.amount, 0);
    ok(res, { period: req.query.period ?? "all", revenue, expense, totalRevenue, totalExpense, netIncome: totalRevenue - totalExpense });
  }),
);

// ── Laporan Neraca (Balance Sheet) per tanggal ──
router.get(
  "/balance-sheet",
  asyncHandler(async (req, res) => {
    const asOf = req.query.asOf ? new Date(String(req.query.asOf) + "T23:59:59") : new Date();
    const lines = await prisma.journalLine.findMany({ where: { entry: { date: { lte: asOf } } }, include: { account: true } });
    const agg = new Map<string, { code: string; name: string; type: string; amount: number }>();
    let income = 0;
    for (const l of lines) {
      const a = l.account;
      if (a.type === "REVENUE") income += Number(l.credit) - Number(l.debit);
      else if (a.type === "EXPENSE") income -= Number(l.debit) - Number(l.credit);
      else {
        const e = agg.get(a.id) ?? { code: a.code, name: a.name, type: a.type, amount: 0 };
        // Aset normal debit; kewajiban & ekuitas normal kredit.
        e.amount += a.type === "ASSET" ? Number(l.debit) - Number(l.credit) : Number(l.credit) - Number(l.debit);
        agg.set(a.id, e);
      }
    }
    const rows = [...agg.values()].filter((r) => Math.abs(r.amount) > 0.001).sort((a, b) => a.code.localeCompare(b.code));
    const assets = rows.filter((r) => r.type === "ASSET");
    const liabilities = rows.filter((r) => r.type === "LIABILITY");
    const equity = rows.filter((r) => r.type === "EQUITY");
    const totalAssets = assets.reduce((s, r) => s + r.amount, 0);
    const totalLiabilities = liabilities.reduce((s, r) => s + r.amount, 0);
    const totalEquity = equity.reduce((s, r) => s + r.amount, 0) + income; // + laba tahun berjalan
    ok(res, {
      asOf: asOf.toISOString().slice(0, 10),
      assets, liabilities, equity,
      currentEarnings: income,
      totalAssets, totalLiabilities, totalEquity,
      balanced: Math.abs(totalAssets - (totalLiabilities + totalEquity)) < 1,
    });
  }),
);

export default router;
