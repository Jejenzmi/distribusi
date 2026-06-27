import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { ok, asyncHandler, ApiError } from "../lib/http.js";
import { postJournal, ACC } from "../services/accounting.js";
import { audit } from "../lib/audit.js";

const router = Router();

function range(period: string) {
  const [y, m] = period.split("-").map(Number);
  return { start: new Date(y, m - 1, 1), end: new Date(y, m, 1), y, m };
}

/** Trial balance from journal lines whose entry date is before `before`. */
async function trialBalance(client: any, before?: Date) {
  const lines = await client.journalLine.findMany({
    where: before ? { entry: { date: { lt: before } } } : {},
    include: { account: true },
  });
  const map = new Map<string, { code: string; name: string; type: string; debit: number; credit: number }>();
  for (const l of lines) {
    const a = l.account;
    const cur = map.get(a.code) ?? { code: a.code, name: a.name, type: a.type, debit: 0, credit: 0 };
    cur.debit += Number(l.debit);
    cur.credit += Number(l.credit);
    map.set(a.code, cur);
  }
  return [...map.values()].map((a) => ({ ...a, balance: a.debit - a.credit })).sort((x, y) => x.code.localeCompare(y.code));
}

// ── List periods (gabungan record + bulan yang ada transaksi) ──
router.get(
  "/",
  asyncHandler(async (_req, res) => {
    const [records, entries] = await Promise.all([
      prisma.accountingPeriod.findMany(),
      prisma.journalEntry.findMany({ select: { date: true } }),
    ]);
    const byPeriod = new Map(records.map((r) => [r.period, r]));
    const months = new Set<string>([...byPeriod.keys()]);
    for (const e of entries) months.add(e.date.toISOString().slice(0, 7));

    const rows = [...months].sort().reverse().map((period) => {
      const r = byPeriod.get(period);
      return {
        period,
        status: r?.status ?? "OPEN",
        closedAt: r?.closedAt ?? null,
        netIncome: r?.netIncome ? Number(r.netIncome) : null,
      };
    });
    ok(res, rows);
  }),
);

// ── Snapshot cut-off (immutable) periode tertutup ──
router.get(
  "/:period/snapshot",
  asyncHandler(async (req, res) => {
    const p = await prisma.accountingPeriod.findUnique({ where: { period: req.params.period } });
    if (!p || p.status !== "CLOSED") throw ApiError.badRequest("Periode belum ditutup");
    ok(res, { period: p.period, closedAt: p.closedAt, netIncome: Number(p.netIncome ?? 0), snapshot: p.snapshot });
  }),
);

// ── Buka Buku (buka/reopen periode) ──
router.post(
  "/:period/open",
  asyncHandler(async (req, res) => {
    const period = z.string().regex(/^\d{4}-\d{2}$/).parse(req.params.period);
    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.accountingPeriod.findUnique({ where: { period } });
      // Reopen: hapus jurnal penutup periode ini agar bisa ditutup ulang bersih.
      if (existing?.status === "CLOSED") {
        const closing = await tx.journalEntry.findFirst({ where: { refType: "CLOSING", refId: period } });
        if (closing) {
          await tx.journalLine.deleteMany({ where: { entryId: closing.id } });
          await tx.journalEntry.delete({ where: { id: closing.id } });
        }
      }
      return tx.accountingPeriod.upsert({
        where: { period },
        create: { period, status: "OPEN" },
        update: { status: "OPEN", closedAt: null, closedBy: null, netIncome: null, snapshot: undefined },
      });
    });
    await audit({ userId: req.user?.sub, action: "OPEN_PERIOD", entity: "AccountingPeriod", entityId: period, ip: req.ip });
    ok(res, result);
  }),
);

// ── Tutup Buku ──
router.post(
  "/:period/close",
  asyncHandler(async (req, res) => {
    const period = z.string().regex(/^\d{4}-\d{2}$/).parse(req.params.period);
    const { start, end, y, m } = range(period);

    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.accountingPeriod.findUnique({ where: { period } });
      if (existing?.status === "CLOSED") throw ApiError.badRequest("Periode sudah ditutup");

      // Verifikasi seluruh buku balance.
      const tbAll = await trialBalance(tx);
      const td = tbAll.reduce((s, a) => s + a.debit, 0);
      const tc = tbAll.reduce((s, a) => s + a.credit, 0);
      if (Math.abs(td - tc) > 0.01) throw ApiError.badRequest("Buku tidak balance, tidak bisa ditutup");

      // Saldo nominal (pendapatan/beban) dalam periode → jurnal penutup ke Laba Ditahan.
      const periodLines = await tx.journalLine.findMany({
        where: { entry: { date: { gte: start, lt: end } } },
        include: { account: true },
      });
      const acc = new Map<string, { code: string; type: string; debit: number; credit: number }>();
      for (const l of periodLines) {
        const a = l.account;
        const cur = acc.get(a.code) ?? { code: a.code, type: a.type, debit: 0, credit: 0 };
        cur.debit += Number(l.debit);
        cur.credit += Number(l.credit);
        acc.set(a.code, cur);
      }

      const lines: { accountCode: string; debit?: number; credit?: number }[] = [];
      let income = 0;
      for (const a of acc.values()) {
        if (a.type === "REVENUE") {
          const net = a.credit - a.debit; // pendapatan positif = kredit
          if (Math.abs(net) < 0.001) continue;
          lines.push(net >= 0 ? { accountCode: a.code, debit: net } : { accountCode: a.code, credit: -net });
          income += net;
        } else if (a.type === "EXPENSE") {
          const net = a.debit - a.credit; // beban positif = debit
          if (Math.abs(net) < 0.001) continue;
          lines.push(net >= 0 ? { accountCode: a.code, credit: net } : { accountCode: a.code, debit: -net });
          income -= net;
        }
      }
      if (Math.abs(income) >= 0.001) {
        lines.push(income >= 0 ? { accountCode: ACC.RETAINED_EARNINGS, credit: income } : { accountCode: ACC.RETAINED_EARNINGS, debit: -income });
      }

      const closingDate = new Date(end.getTime() - 1000); // detik terakhir periode
      if (lines.length > 0) {
        await postJournal(tx, { memo: `Jurnal penutup ${period}`, refType: "CLOSING", refId: period, lines, date: closingDate });
      }

      // Snapshot neraca saldo s/d akhir periode (termasuk jurnal penutup) — immutable.
      const snapshot = await trialBalance(tx, end);

      return tx.accountingPeriod.upsert({
        where: { period },
        create: { period, status: "CLOSED", closedAt: new Date(), closedBy: req.user?.username, netIncome: income, snapshot: snapshot as any },
        update: { status: "CLOSED", closedAt: new Date(), closedBy: req.user?.username, netIncome: income, snapshot: snapshot as any },
      });
    });
    await audit({ userId: req.user?.sub, action: "CLOSE_PERIOD", entity: "AccountingPeriod", entityId: period, after: { netIncome: Number(result.netIncome ?? 0) }, ip: req.ip });
    ok(res, { period: result.period, status: result.status, netIncome: Number(result.netIncome ?? 0), closedAt: result.closedAt });
  }),
);

export default router;
