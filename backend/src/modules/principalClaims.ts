import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { ok, asyncHandler, ApiError } from "../lib/http.js";
import { requirePermission } from "../middleware/auth.js";
import { nextDocNumber } from "../lib/sequence.js";
import { moveStock } from "../services/inventory.js";
import { postJournal, ACC, ensureAccount } from "../services/accounting.js";
import { audit } from "../lib/audit.js";

const router = Router();

const GOODS = ["EXPIRED", "DAMAGED", "RETURN"]; // klaim barang fisik (kurangi stok)

router.get(
  "/",
  requirePermission("finance.read"),
  asyncHandler(async (_req, res) => {
    const rows = await prisma.principalClaim.findMany({
      include: { principal: { select: { name: true } }, items: { include: { product: { select: { name: true, sku: true } } } } },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    ok(res, rows);
  }),
);

const createSchema = z.object({
  principalId: z.string().min(1),
  type: z.enum(["EXPIRED", "DAMAGED", "RETURN", "REBATE"]),
  warehouseId: z.string().optional(),
  note: z.string().optional(),
  amount: z.coerce.number().nonnegative().optional(), // utk REBATE
  items: z.array(z.object({ productId: z.string().min(1), qty: z.coerce.number().positive(), unitCost: z.coerce.number().nonnegative().optional() })).optional(),
});

router.post(
  "/",
  requirePermission("finance.write"),
  asyncHandler(async (req, res) => {
    const input = createSchema.parse(req.body);
    const isGoods = GOODS.includes(input.type);
    if (isGoods && (!input.items?.length || !input.warehouseId)) throw ApiError.badRequest("Klaim barang butuh gudang & minimal 1 item");
    if (!isGoods && !input.amount) throw ApiError.badRequest("Rebate butuh nominal");

    let amount = input.amount ?? 0;
    let itemRows: { productId: string; qty: number; unitCost: number; subtotal: number }[] = [];
    if (isGoods) {
      const products = await prisma.product.findMany({ where: { id: { in: input.items!.map((i) => i.productId) } } });
      itemRows = input.items!.map((i) => {
        const cost = i.unitCost ?? Number(products.find((p) => p.id === i.productId)?.costPrice ?? 0);
        return { productId: i.productId, qty: i.qty, unitCost: cost, subtotal: i.qty * cost };
      });
      amount = itemRows.reduce((s, r) => s + r.subtotal, 0);
    }

    const claim = await prisma.$transaction(async (tx) => {
      const number = await nextDocNumber(tx, "CLAIM-2026", "CLAIM");
      return tx.principalClaim.create({
        data: {
          number, principalId: input.principalId, type: input.type, warehouseId: input.warehouseId,
          note: input.note, amount, createdById: req.user?.sub,
          items: { create: itemRows },
        },
        include: { items: true },
      });
    });
    await audit({ userId: req.user?.sub, action: "CREATE", entity: "PrincipalClaim", entityId: claim.id, ip: req.ip });
    res.status(201);
    ok(res, claim);
  }),
);

// Transisi status non-keuangan: SUBMITTED / APPROVED / REJECTED.
router.post(
  "/:id/status",
  requirePermission("finance.write"),
  asyncHandler(async (req, res) => {
    const status = z.object({ status: z.enum(["SUBMITTED", "APPROVED", "REJECTED"]) }).parse(req.body).status;
    const c = await prisma.principalClaim.findUnique({ where: { id: req.params.id } });
    if (!c) throw ApiError.notFound("Klaim tidak ditemukan");
    if (c.status === "SETTLED") throw ApiError.badRequest("Klaim sudah diselesaikan");
    const updated = await prisma.principalClaim.update({ where: { id: c.id }, data: { status } });
    await audit({ userId: req.user?.sub, action: status, entity: "PrincipalClaim", entityId: c.id, ip: req.ip });
    ok(res, updated);
  }),
);

// Selesaikan klaim → kurangi stok (klaim barang) + jurnal otomatis.
router.post(
  "/:id/settle",
  requirePermission("finance.write"),
  asyncHandler(async (req, res) => {
    const method = z.object({ method: z.enum(["AP_CREDIT", "CASH"]) }).parse(req.body).method;
    const claim = await prisma.principalClaim.findUnique({ where: { id: req.params.id }, include: { items: true } });
    if (!claim) throw ApiError.notFound("Klaim tidak ditemukan");
    if (claim.status !== "APPROVED") throw ApiError.badRequest("Klaim harus berstatus Disetujui dulu");
    const amount = Number(claim.amount);
    if (amount <= 0) throw ApiError.badRequest("Nominal klaim 0");
    const isGoods = GOODS.includes(claim.type);
    const debitAcc = method === "AP_CREDIT" ? ACC.AP : ACC.CASH; // kurangi hutang ke prinsipal / terima tunai
    const creditAcc = isGoods ? ACC.INVENTORY : ACC.OTHER_INCOME; // barang keluar dari persediaan / pendapatan rebate

    const updated = await prisma.$transaction(async (tx) => {
      if (isGoods) {
        if (!claim.warehouseId) throw ApiError.badRequest("Gudang klaim tidak ada");
        // Guard dobel-keluar: pastikan stok cukup (mis. barang sudah ter-write-off lewat Inventori).
        for (const it of claim.items) {
          const bal = await tx.stockBalance.findUnique({ where: { productId_warehouseId: { productId: it.productId, warehouseId: claim.warehouseId } } });
          if (Number(bal?.qty ?? 0) < Number(it.qty)) {
            const prod = await tx.product.findUnique({ where: { id: it.productId }, select: { name: true } });
            throw ApiError.badRequest(`Stok "${prod?.name}" tidak cukup untuk klaim (tersedia ${Number(bal?.qty ?? 0)}, diklaim ${Number(it.qty)}). Mungkin sudah di-write-off/dikeluarkan. Klaim & write-off tidak boleh dobel.`);
          }
        }
        for (const it of claim.items) {
          await moveStock(tx, { productId: it.productId, warehouseId: claim.warehouseId, type: "OUT", qty: -Number(it.qty), refType: "PRINCIPAL_CLAIM", refId: claim.id, note: `Klaim ${claim.type} ke prinsipal`, value: -Number(it.subtotal) });
        }
      } else {
        await ensureAccount(tx, ACC.OTHER_INCOME, "Pendapatan Lain-lain (Klaim & Rebate Prinsipal)", "REVENUE");
      }
      await postJournal(tx, {
        memo: `Penyelesaian klaim/rebate prinsipal ${claim.number} (${method})`,
        refType: "PRINCIPAL_CLAIM", refId: claim.id,
        lines: [{ accountCode: debitAcc, debit: amount }, { accountCode: creditAcc, credit: amount }],
      });
      return tx.principalClaim.update({ where: { id: claim.id }, data: { status: "SETTLED", settleMethod: method, settledAt: new Date() } });
    });
    await audit({ userId: req.user?.sub, action: "SETTLE", entity: "PrincipalClaim", entityId: claim.id, after: { amount, method }, ip: req.ip });
    ok(res, updated);
  }),
);

export default router;
