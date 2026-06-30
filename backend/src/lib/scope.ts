import { prisma } from "./prisma.js";
import { ApiError } from "./http.js";

/** Tolak operasi tulis bila user cabang memakai gudang di luar cabangnya (admin bebas). */
export async function assertBranchWarehouse(req: any, warehouseId: string) {
  if (req?.user?.role === "admin" || !req?.user?.branchId) return;
  const wh = await prisma.warehouse.findUnique({ where: { id: warehouseId }, select: { branchId: true } });
  if (wh?.branchId !== req.user.branchId) throw ApiError.forbidden("Gudang di luar cabang Anda");
}

/**
 * Daftar id gudang milik cabang user (untuk isolasi data per cabang).
 * - admin atau user tanpa branchId → null (tanpa batas, lihat semua).
 * - selain itu → array id gudang di cabang user.
 *
 * Dipakai untuk memfilter entitas yang menyimpan warehouseId (langsung atau via relasi),
 * mis. `where: { warehouseId: ids ? { in: ids } : undefined }`.
 */
export async function branchWarehouseIds(req: any): Promise<string[] | null> {
  if (req?.user?.role === "admin" || !req?.user?.branchId) return null;
  const whs = await prisma.warehouse.findMany({ where: { branchId: req.user.branchId }, select: { id: true } });
  return whs.map((w) => w.id);
}
