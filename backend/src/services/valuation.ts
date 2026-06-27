import type { Prisma } from "@prisma/client";
import { ApiError } from "../lib/http.js";

export type InventoryMethod = "FIFO" | "LIFO" | "AVERAGE";

/**
 * Catat satu lapisan biaya saat stok MASUK (penerimaan PO, retur jual, transfer masuk).
 * Satu layer = qty pada harga pokok tertentu, dikonsumsi nanti saat stok keluar.
 */
export async function addCostLayer(
  tx: Prisma.TransactionClient,
  p: { productId: string; warehouseId: string; qty: number; unitCost: number; refType?: string; refId?: string; batchNo?: string | null; expiryDate?: Date | null },
) {
  if (p.qty <= 0) return;
  await tx.costLayer.create({
    data: {
      productId: p.productId,
      warehouseId: p.warehouseId,
      qtyRemaining: p.qty,
      unitCost: p.unitCost,
      batchNo: p.batchNo ?? null,
      expiryDate: p.expiryDate ?? null,
      refType: p.refType,
      refId: p.refId,
    },
  });
}

/**
 * Konsumsi stok KELUAR (penjualan, retur ke vendor, transfer keluar) dan hitung HPP
 * sesuai metode persediaan:
 *   - FIFO    : ambil layer paling lama dulu.
 *   - LIFO    : ambil layer paling baru dulu.
 *   - AVERAGE : nilai pada rata-rata tertimbang harga pokok berjalan (fallbackUnitCost).
 *
 * `fallbackUnitCost` = product.costPrice (rata-rata berjalan). Dipakai untuk AVERAGE,
 * dan untuk membuat layer pembuka bila stok lama belum punya layer (lazy init / migrasi).
 *
 * Mengembalikan total HPP (Rupiah) untuk qty yang dikeluarkan.
 */
export async function consumeCost(
  tx: Prisma.TransactionClient,
  p: { productId: string; warehouseId: string; qty: number; method: InventoryMethod; fallbackUnitCost: number; fefo?: boolean; now?: Date },
): Promise<number> {
  const need0 = Number(p.qty);
  if (need0 <= 0) return 0;

  // ── FEFO (produk ber-kadaluarsa): keluarkan batch yang paling cepat kadaluarsa
  //    lebih dulu, dan TOLAK batch yang sudah kadaluarsa (tidak boleh dijual). ──
  if (p.fefo) {
    const now = p.now ?? new Date();
    const fetchF = () =>
      tx.costLayer.findMany({
        where: { productId: p.productId, warehouseId: p.warehouseId, qtyRemaining: { gt: 0 }, OR: [{ expiryDate: null }, { expiryDate: { gte: now } }] },
        orderBy: [{ expiryDate: "asc" }, { seq: "asc" }],
      });
    let layers = await fetchF();
    const avail = layers.reduce((s, l) => s + Number(l.qtyRemaining), 0);
    if (avail < need0 - 1e-6) {
      // Cek apakah kekurangan tertutup oleh batch yang KADALUARSA → blokir penjualan.
      const all = await tx.costLayer.findMany({ where: { productId: p.productId, warehouseId: p.warehouseId, qtyRemaining: { gt: 0 } } });
      const allAvail = all.reduce((s, l) => s + Number(l.qtyRemaining), 0);
      if (allAvail >= need0 - 1e-6) {
        throw ApiError.badRequest("Stok yang tersedia sudah/akan kadaluarsa — tidak boleh dijual (FEFO). Lakukan write-off batch kadaluarsa dulu.");
      }
      // Benar-benar belum ada batch (stok lama) → layer pembuka tanpa kadaluarsa.
      await tx.costLayer.create({ data: { productId: p.productId, warehouseId: p.warehouseId, qtyRemaining: need0 - allAvail, unitCost: p.fallbackUnitCost, refType: "OPENING" } });
      layers = await fetchF();
    }
    let need = need0;
    let cost = 0;
    for (const l of layers) {
      if (need <= 1e-9) break;
      const take = Math.min(Number(l.qtyRemaining), need);
      cost += take * Number(l.unitCost);
      await tx.costLayer.update({ where: { id: l.id }, data: { qtyRemaining: Number(l.qtyRemaining) - take } });
      need -= take;
    }
    return cost;
  }

  const order: "asc" | "desc" = p.method === "LIFO" ? "desc" : "asc";

  const fetchLayers = () =>
    tx.costLayer.findMany({
      where: { productId: p.productId, warehouseId: p.warehouseId, qtyRemaining: { gt: 0 } },
      orderBy: { seq: order },
    });

  let layers = await fetchLayers();
  const available = layers.reduce((s, l) => s + Number(l.qtyRemaining), 0);

  // Lazy init: stok lama tanpa layer → buat layer pembuka senilai harga pokok berjalan.
  if (available < need0 - 1e-6) {
    await tx.costLayer.create({
      data: {
        productId: p.productId,
        warehouseId: p.warehouseId,
        qtyRemaining: need0 - available,
        unitCost: p.fallbackUnitCost,
        refType: "OPENING",
      },
    });
    layers = await fetchLayers();
  }

  // AVERAGE: rata-rata tertimbang dari layer gudang ini; kurangi tiap layer SECARA
  // PROPORSIONAL agar sisa stok tetap pada rata-rata yang sama (true moving average).
  if (p.method === "AVERAGE") {
    const totalQty = layers.reduce((s, l) => s + Number(l.qtyRemaining), 0);
    const totalVal = layers.reduce((s, l) => s + Number(l.qtyRemaining) * Number(l.unitCost), 0);
    const avg = totalQty > 0 ? totalVal / totalQty : p.fallbackUnitCost;
    const ratio = totalQty > 0 ? Math.min(1, need0 / totalQty) : 0;
    for (const l of layers) {
      await tx.costLayer.update({ where: { id: l.id }, data: { qtyRemaining: Number(l.qtyRemaining) * (1 - ratio) } });
    }
    return avg * need0;
  }

  // FIFO / LIFO: HPP = jumlah (qty diambil × harga pokok layer tersebut).
  let need = need0;
  let cost = 0;
  for (const l of layers) {
    if (need <= 1e-9) break;
    const take = Math.min(Number(l.qtyRemaining), need);
    cost += take * Number(l.unitCost);
    await tx.costLayer.update({ where: { id: l.id }, data: { qtyRemaining: Number(l.qtyRemaining) - take } });
    need -= take;
  }
  return cost;
}
