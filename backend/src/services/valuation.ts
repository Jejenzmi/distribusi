import type { Prisma } from "@prisma/client";

export type InventoryMethod = "FIFO" | "LIFO" | "AVERAGE";

/**
 * Catat satu lapisan biaya saat stok MASUK (penerimaan PO, retur jual, transfer masuk).
 * Satu layer = qty pada harga pokok tertentu, dikonsumsi nanti saat stok keluar.
 */
export async function addCostLayer(
  tx: Prisma.TransactionClient,
  p: { productId: string; warehouseId: string; qty: number; unitCost: number; refType?: string; refId?: string },
) {
  if (p.qty <= 0) return;
  await tx.costLayer.create({
    data: {
      productId: p.productId,
      warehouseId: p.warehouseId,
      qtyRemaining: p.qty,
      unitCost: p.unitCost,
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
  p: { productId: string; warehouseId: string; qty: number; method: InventoryMethod; fallbackUnitCost: number },
): Promise<number> {
  const need0 = Number(p.qty);
  if (need0 <= 0) return 0;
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
