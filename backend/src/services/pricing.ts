import { prisma } from "../lib/prisma.js";

export interface ResolvedPrice {
  price: number;
  source: string; // "channel:APOTEK" | "umum" | "default"
  minQty: number;
}

export interface PriceRow {
  channel: string | null;
  minQty: number | { toString(): string };
  price: number | { toString(): string };
}

/**
 * Pilih harga dari baris price-list (PURE — mudah diuji).
 * Prioritas: baris channel-spesifik > baris umum (channel null); di antara yang cocok,
 * pilih tier minQty TERBESAR yang ≤ qty. Fallback ke `fallbackPrice` bila tak ada yang cocok.
 */
export function selectPrice(rows: PriceRow[], channel: string | null, qty: number, fallbackPrice: number): ResolvedPrice {
  const matches = rows.filter((r) => Number(r.minQty) <= qty && (r.channel === channel || r.channel == null));
  if (matches.length) {
    matches.sort((a, b) => (b.channel ? 1 : 0) - (a.channel ? 1 : 0) || Number(b.minQty) - Number(a.minQty));
    const p = matches[0];
    return { price: Number(p.price), source: p.channel ? `channel:${p.channel}` : "umum", minQty: Number(p.minQty) };
  }
  return { price: fallbackPrice, source: "default", minQty: 1 };
}

/** Resolusi harga jual: ambil price-list dari DB lalu pilih via selectPrice(). */
export async function resolvePrice(productId: string, channel: string | null, qty: number): Promise<ResolvedPrice> {
  const [rows, prod] = await Promise.all([
    prisma.productPrice.findMany({ where: { productId, minQty: { lte: qty } } }),
    prisma.product.findUnique({ where: { id: productId }, select: { salePrice: true } }),
  ]);
  return selectPrice(rows as any, channel, qty, Number(prod?.salePrice ?? 0));
}
