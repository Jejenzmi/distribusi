import type { Prisma } from "@prisma/client";
import { nextDocNumber } from "../lib/sequence.js";
import { ApiError } from "../lib/http.js";

/** Account codes used by automatic posting (must exist in COA seed). */
export const ACC = {
  CASH: "1-1000",
  CASH_SALESMAN: "1-1100", // Kas di Tangan Salesman (titipan tagihan sebelum disetor)
  AR: "1-1200", // Piutang Usaha
  INVENTORY: "1-1300",
  AP: "2-1000", // Hutang Usaha
  SALES_REVENUE: "4-1000",
  SALES_RETURN: "4-2000", // contra-revenue
  COGS: "5-1000",
  OPEX: "6-1000", // Beban Operasional
  FREIGHT_OUT: "6-1100", // Beban Ongkos Kirim (ekspedisi/3PL)
  RETAINED_EARNINGS: "3-2000", // Laba Ditahan
  VAT_OUT: "2-2000", // PPN Keluaran
  VAT_IN: "1-1400", // PPN Masukan
  GOODS_IN_TRANSIT: "1-1350", // Persediaan Dalam Perjalanan (antar-gudang)
  FIXED_ASSET: "1-1500", // Aset Tetap
  ACCUM_DEP: "1-1600", // Akumulasi Penyusutan (kontra-aset)
  DEP_EXPENSE: "6-2000", // Beban Penyusutan
  OTHER_INCOME: "4-9000", // Pendapatan Lain-lain (klaim & rebate prinsipal)
  WHT_PAYABLE: "2-2100", // Hutang PPh 23 (dipotong dari pembayaran ke vendor jasa)
  WHT_PREPAID: "1-1450", // PPh 23 Dibayar Dimuka (dipotong pelanggan dari pembayaran ke kita)
} as const;

/** Pastikan satu akun COA ada (buat bila belum) — untuk posting yang butuh akun khusus. */
export async function ensureAccount(tx: Prisma.TransactionClient, code: string, name: string, type: "ASSET" | "LIABILITY" | "EQUITY" | "REVENUE" | "EXPENSE") {
  await tx.account.upsert({ where: { code }, create: { code, name, type }, update: {} });
}

type Line = { accountCode: string; debit?: number; credit?: number };

/**
 * Post a balanced journal entry by account CODE. Validates debit == credit.
 * Must be called inside a transaction.
 */
/** Reject posting into a period that has been closed (tutup buku). */
export async function assertPeriodOpen(tx: Prisma.TransactionClient, date: Date) {
  const period = date.toISOString().slice(0, 7); // YYYY-MM
  const p = await tx.accountingPeriod.findUnique({ where: { period } });
  if (p?.status === "CLOSED") {
    throw ApiError.badRequest(`Periode ${period} sudah ditutup (tutup buku) — transaksi tidak bisa diposting.`);
  }
}

export async function postJournal(
  tx: Prisma.TransactionClient,
  params: { memo: string; refType: string; refId: string; lines: Line[]; date?: Date },
) {
  const date = params.date ?? new Date();
  await assertPeriodOpen(tx, date);

  const totalDebit = params.lines.reduce((s, l) => s + (l.debit ?? 0), 0);
  const totalCredit = params.lines.reduce((s, l) => s + (l.credit ?? 0), 0);
  if (Math.abs(totalDebit - totalCredit) > 0.001) {
    throw ApiError.badRequest(
      `Journal not balanced: debit ${totalDebit} != credit ${totalCredit}`,
    );
  }

  const codes = [...new Set(params.lines.map((l) => l.accountCode))];
  const accounts = await tx.account.findMany({ where: { code: { in: codes } } });
  const byCode = new Map(accounts.map((a) => [a.code, a.id]));
  for (const c of codes) {
    if (!byCode.has(c)) throw ApiError.badRequest(`Account code not found: ${c}`);
  }

  const number = await nextDocNumber(tx, "JV-2026", "JV");
  return tx.journalEntry.create({
    data: {
      number,
      date,
      memo: params.memo,
      refType: params.refType,
      refId: params.refId,
      lines: {
        create: params.lines.map((l) => ({
          accountId: byCode.get(l.accountCode)!,
          debit: l.debit ?? 0,
          credit: l.credit ?? 0,
        })),
      },
    },
  });
}
