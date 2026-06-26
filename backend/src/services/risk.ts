import type { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";

export type RiskClass = "LOW" | "MEDIUM" | "HIGH";

export interface CreditProfile {
  customerId: string;
  code: string;
  name: string;
  creditLimit: number;
  outstanding: number;
  available: number;
  overdueAmount: number;
  overdueCount: number;
  utilization: number; // 0..1
  invoiceCount: number;
  score: number; // 0..100
  riskClass: RiskClass;
  recommendation: string;
  factors: { label: string; impact: number }[]; // negative = lowers score
}

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/** Outstanding AR for a customer = Σ(total − paid − credited) over their invoices. */
export async function customerOutstanding(
  client: Prisma.TransactionClient | typeof prisma,
  customerId: string,
): Promise<number> {
  const invoices = await client.invoice.findMany({ where: { customerId } });
  return invoices.reduce((s, i) => s + (Number(i.total) - Number(i.paidAmount) - Number(i.creditedAmount)), 0);
}

function classify(score: number): RiskClass {
  if (score >= 75) return "LOW";
  if (score >= 50) return "MEDIUM";
  return "HIGH";
}

function recommend(cls: RiskClass, available: number): string {
  if (cls === "LOW") return `Risiko rendah — kredit dapat dilanjutkan. Sisa limit ${rupiah(available)}.`;
  if (cls === "MEDIUM") return `Risiko sedang — pantau pembayaran, batasi pada sisa limit ${rupiah(available)}.`;
  return "Risiko tinggi — wajibkan pembayaran tunai/DP atau tagih piutang jatuh tempo dulu.";
}

const rupiah = (n: number) => "Rp " + Math.round(n).toLocaleString("id-ID");

/** Compute the full credit profile for one customer from live AR data. */
export async function creditProfile(customerId: string): Promise<CreditProfile | null> {
  const customer = await prisma.customer.findUnique({ where: { id: customerId }, include: { invoices: true } });
  if (!customer) return null;
  return build(customer);
}

/** Compute credit profiles for all customers (for the risk dashboard). */
export async function allCreditProfiles(): Promise<CreditProfile[]> {
  const customers = await prisma.customer.findMany({ include: { invoices: true }, orderBy: { name: "asc" } });
  return customers.map(build).sort((a, b) => a.score - b.score); // riskiest first
}

function build(customer: { id: string; code: string; name: string; creditLimit: any; invoices: any[] }): CreditProfile {
  const now = Date.now();
  const creditLimit = Number(customer.creditLimit);
  let outstanding = 0;
  let overdueAmount = 0;
  let overdueCount = 0;

  for (const inv of customer.invoices) {
    const open = Number(inv.total) - Number(inv.paidAmount) - Number(inv.creditedAmount);
    if (open <= 0.001) continue;
    outstanding += open;
    if (inv.dueDate && new Date(inv.dueDate).getTime() < now) {
      overdueAmount += open;
      overdueCount += 1;
    }
  }

  const utilization = creditLimit > 0 ? Math.min(1, outstanding / creditLimit) : outstanding > 0 ? 1 : 0;
  const overdueRatio = outstanding > 0 ? Math.min(1, overdueAmount / outstanding) : 0;

  const utilPenalty = Math.round(utilization * 30);
  const overduePenalty = Math.round(overdueRatio * 50);
  const overdueFlag = overdueCount > 0 ? 10 : 0;
  const score = clamp(100 - utilPenalty - overduePenalty - overdueFlag, 0, 100);
  const riskClass = classify(score);
  const available = Math.max(0, creditLimit - outstanding);

  const factors = [
    { label: `Utilisasi limit ${(utilization * 100).toFixed(0)}%`, impact: -utilPenalty },
    { label: `Tunggakan jatuh tempo ${overdueCount} faktur`, impact: -overduePenalty },
  ];
  if (overdueFlag) factors.push({ label: "Ada faktur lewat jatuh tempo", impact: -overdueFlag });

  return {
    customerId: customer.id,
    code: customer.code,
    name: customer.name,
    creditLimit,
    outstanding,
    available,
    overdueAmount,
    overdueCount,
    utilization,
    invoiceCount: customer.invoices.length,
    score,
    riskClass,
    recommendation: recommend(riskClass, available),
    factors,
  };
}

/** Check whether a new order amount fits the customer's remaining credit. */
export async function creditCheck(
  client: Prisma.TransactionClient | typeof prisma,
  customerId: string,
  amount: number,
): Promise<{ ok: boolean; creditLimit: number; outstanding: number; available: number; afterOrder: number }> {
  const customer = await client.customer.findUnique({ where: { id: customerId } });
  const creditLimit = Number(customer?.creditLimit ?? 0);
  const outstanding = await customerOutstanding(client, customerId);
  const afterOrder = outstanding + amount;
  // creditLimit 0 = tanpa batas (tidak diperiksa)
  const ok = creditLimit <= 0 || afterOrder <= creditLimit + 0.001;
  return { ok, creditLimit, outstanding, available: Math.max(0, creditLimit - outstanding), afterOrder };
}
