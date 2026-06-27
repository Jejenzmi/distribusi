import type { Prisma } from "@prisma/client";
import { ApiError } from "../lib/http.js";

/**
 * Apply a stock movement and update the running balance atomically.
 * `qty` is signed magnitude; `type` records the semantic.
 * Must be called inside a transaction.
 */
export async function moveStock(
  tx: Prisma.TransactionClient,
  params: {
    productId: string;
    warehouseId: string;
    type: "IN" | "OUT" | "ADJUST" | "TRANSFER";
    qty: number; // signed: + adds, - removes
    refType?: string;
    refId?: string;
    note?: string;
    allowNegative?: boolean;
    value?: number; // nilai/HPP gerakan (signed) untuk kartu stok
  },
) {
  const balance = await tx.stockBalance.findUnique({
    where: { productId_warehouseId: { productId: params.productId, warehouseId: params.warehouseId } },
  });
  const current = balance ? Number(balance.qty) : 0;
  const after = current + params.qty;
  if (after < 0 && !params.allowNegative) {
    throw ApiError.badRequest(`Stok tidak cukup (tersedia ${current}, diminta ${-params.qty})`);
  }

  await tx.stockBalance.upsert({
    where: { productId_warehouseId: { productId: params.productId, warehouseId: params.warehouseId } },
    create: { productId: params.productId, warehouseId: params.warehouseId, qty: after },
    update: { qty: after },
  });

  await tx.stockMovement.create({
    data: {
      productId: params.productId,
      warehouseId: params.warehouseId,
      type: params.type,
      qty: params.qty,
      balanceAfter: after,
      value: params.value,
      refType: params.refType,
      refId: params.refId,
      note: params.note,
    },
  });

  return after;
}
