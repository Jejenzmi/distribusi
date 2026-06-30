import { prisma } from "../lib/prisma.js";

export interface ResolvedPrice {
  price: number;
  source: string; // "channel:APOTEK" | "umum" | "default"
  minQty: number;
}

/**
 * Resolusi harga jual: per produk → per channel outlet → tier minimal qty.
 * Prioritas: baris channel-spesifik > baris umum (channel null); di antara yang cocok,
 * pilih tier minQty TERBESAR yang ≤ qty pesan. Fallback ke Product.salePrice.
 */
export async function resolvePrice(productId: string, channel: string | null, qty: number): Promise<ResolvedPrice> {
  const rows = await prisma.productPrice.findMany({ where: { productId, minQty: { lte: qty } } });
  const matches = rows.filter((r) => r.channel === channel || r.channel == null);
  if (matches.length) {
    matches.sort((a, b) => (b.channel ? 1 : 0) - (a.channel ? 1 : 0) || Number(b.minQty) - Number(a.minQty));
    const p = matches[0];
    return { price: Number(p.price), source: p.channel ? `channel:${p.channel}` : "umum", minQty: Number(p.minQty) };
  }
  const prod = await prisma.product.findUnique({ where: { id: productId }, select: { salePrice: true } });
  return { price: Number(prod?.salePrice ?? 0), source: "default", minQty: 1 };
}
