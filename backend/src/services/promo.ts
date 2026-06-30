import { prisma } from "../lib/prisma.js";

export interface BonusLine { productId: string; qty: number; promoName: string }

export interface PromoRow {
  buyProductId: string;
  minQty: number | { toString(): string };
  bonusProductId: string;
  bonusQty: number | { toString(): string };
  channel: string | null;
  startDate?: Date | null;
  endDate?: Date | null;
  name: string;
}

/**
 * Hitung bonus dari daftar promo untuk baris order (PURE — mudah diuji).
 * Beli buyProduct ≥ minQty (channel & periode cocok) → bonusProduct × bonusQty × kelipatan.
 * Bonus untuk produk yang sama digabung.
 */
export function bonusesFrom(promos: PromoRow[], lines: { productId: string; qty: number }[], channel: string | null, now: Date): BonusLine[] {
  const merged = new Map<string, BonusLine>();
  for (const l of lines) {
    for (const p of promos) {
      if (p.buyProductId !== l.productId) continue;
      if (p.channel && p.channel !== channel) continue;
      if (p.startDate && now < p.startDate) continue;
      if (p.endDate && now > p.endDate) continue;
      const mult = Math.floor(Number(l.qty) / Number(p.minQty));
      if (mult < 1) continue;
      const bonusQty = mult * Number(p.bonusQty);
      const cur = merged.get(p.bonusProductId);
      if (cur) cur.qty += bonusQty;
      else merged.set(p.bonusProductId, { productId: p.bonusProductId, qty: bonusQty, promoName: p.name });
    }
  }
  return [...merged.values()];
}

/** Ambil promo aktif dari DB lalu hitung via bonusesFrom(). */
export async function computeBonuses(
  lines: { productId: string; qty: number }[],
  channel: string | null,
  now: Date = new Date(),
): Promise<BonusLine[]> {
  const buyIds = [...new Set(lines.map((l) => l.productId))];
  if (!buyIds.length) return [];
  const promos = await prisma.promo.findMany({ where: { buyProductId: { in: buyIds }, active: true } });
  return bonusesFrom(promos as any, lines, channel, now);
}
