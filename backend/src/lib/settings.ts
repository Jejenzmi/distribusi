import { prisma } from "./prisma.js";

/**
 * Pengaturan aplikasi tersimpan sebagai satu baris (id="singleton").
 * Di-cache di memori agar pembacaan (mis. tarif PPN tiap transaksi) murah.
 */
let cache: Awaited<ReturnType<typeof load>> | null = null;

function load() {
  return prisma.appSetting.upsert({ where: { id: "singleton" }, create: { id: "singleton" }, update: {} });
}

export async function getSettings() {
  if (!cache) cache = await load();
  // LIFO sudah ditiadakan (tak diakui PSAK) — petakan nilai lama ke AVERAGE.
  if (cache.inventoryMethod === "LIFO") cache.inventoryMethod = "AVERAGE";
  return cache;
}

export function invalidateSettings() {
  cache = null;
}

/** Tarif PPN aktif (mis. 0.11). Fallback 0.11 bila ada masalah baca. */
export async function getPpnRate(): Promise<number> {
  try {
    return Number((await getSettings()).ppnRate);
  } catch {
    return 0.11;
  }
}
