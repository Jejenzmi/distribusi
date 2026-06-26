import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { ok, asyncHandler, ApiError } from "../lib/http.js";
import { nextDocNumber } from "../lib/sequence.js";
import { tierOf } from "../services/loyalty.js";
import { audit } from "../lib/audit.js";

const router = Router();

// ───────── Leads / Pipeline ─────────
router.get(
  "/leads",
  asyncHandler(async (req, res) => {
    const stage = req.query.stage as string | undefined;
    const rows = await prisma.lead.findMany({
      where: { stage: (stage as any) || undefined },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
    ok(res, rows);
  }),
);

router.get(
  "/pipeline",
  asyncHandler(async (_req, res) => {
    const leads = await prisma.lead.findMany();
    const stages = ["NEW", "QUALIFIED", "WON", "LOST"] as const;
    const summary = stages.map((s) => {
      const items = leads.filter((l) => l.stage === s);
      return { stage: s, count: items.length, value: items.reduce((a, b) => a + Number(b.estimatedValue), 0) };
    });
    ok(res, summary);
  }),
);

const leadCreate = z.object({
  name: z.string().min(1),
  company: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().optional(),
  source: z.string().optional(),
  estimatedValue: z.coerce.number().nonnegative().default(0),
  note: z.string().optional(),
});
router.post(
  "/leads",
  asyncHandler(async (req, res) => {
    const data = leadCreate.parse(req.body);
    const lead = await prisma.lead.create({ data });
    await audit({ userId: req.user?.sub, action: "CREATE", entity: "Lead", entityId: lead.id, after: lead, ip: req.ip });
    res.status(201);
    ok(res, lead);
  }),
);

const leadUpdate = z.object({
  stage: z.enum(["NEW", "QUALIFIED", "WON", "LOST"]).optional(),
  estimatedValue: z.coerce.number().nonnegative().optional(),
  note: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().optional(),
});
router.put(
  "/leads/:id",
  asyncHandler(async (req, res) => {
    const data = leadUpdate.parse(req.body);
    const lead = await prisma.lead.update({ where: { id: req.params.id }, data });
    await audit({ userId: req.user?.sub, action: "UPDATE", entity: "Lead", entityId: lead.id, after: lead, ip: req.ip });
    ok(res, lead);
  }),
);

/** Convert a lead into a customer (marks the lead WON). */
router.post(
  "/leads/:id/convert",
  asyncHandler(async (req, res) => {
    const creditLimit = z.object({ creditLimit: z.coerce.number().nonnegative().default(0) }).parse(req.body).creditLimit;
    const result = await prisma.$transaction(async (tx) => {
      const lead = await tx.lead.findUnique({ where: { id: req.params.id } });
      if (!lead) throw ApiError.notFound("Lead tidak ditemukan");
      if (lead.convertedCustomerId) throw ApiError.badRequest("Lead sudah dikonversi");

      const code = await nextDocNumber(tx, "CUST-AUTO", "CUST");
      const customer = await tx.customer.create({
        data: {
          code,
          name: lead.company || lead.name,
          phone: lead.phone,
          email: lead.email,
          creditLimit,
        },
      });
      await tx.lead.update({ where: { id: lead.id }, data: { stage: "WON", convertedCustomerId: customer.id } });
      return customer;
    });
    await audit({ userId: req.user?.sub, action: "CONVERT", entity: "Lead", entityId: req.params.id, after: result, ip: req.ip });
    ok(res, result);
  }),
);

// ───────── Loyalty ─────────
router.get(
  "/loyalty",
  asyncHandler(async (_req, res) => {
    const accounts = await prisma.loyaltyAccount.findMany({
      include: { customer: { select: { name: true, code: true } } },
      orderBy: { lifetimePoints: "desc" },
    });
    ok(res, accounts.map((a) => ({ ...a, tier: tierOf(a.lifetimePoints) })));
  }),
);

router.get(
  "/loyalty/:customerId",
  asyncHandler(async (req, res) => {
    const account = await prisma.loyaltyAccount.findUnique({
      where: { customerId: req.params.customerId },
      include: { customer: { select: { name: true, code: true } }, transactions: { orderBy: { createdAt: "desc" }, take: 50 } },
    });
    if (!account) throw ApiError.notFound("Akun loyalty tidak ditemukan");
    ok(res, { ...account, tier: tierOf(account.lifetimePoints) });
  }),
);

const redeemSchema = z.object({ points: z.coerce.number().int().positive(), note: z.string().optional() });
router.post(
  "/loyalty/:customerId/redeem",
  asyncHandler(async (req, res) => {
    const input = redeemSchema.parse(req.body);
    const result = await prisma.$transaction(async (tx) => {
      const account = await tx.loyaltyAccount.findUnique({ where: { customerId: req.params.customerId } });
      if (!account) throw ApiError.notFound("Akun loyalty tidak ditemukan");
      if (account.points < input.points) throw ApiError.badRequest(`Poin tidak cukup (saldo ${account.points})`);
      await tx.loyaltyTransaction.create({ data: { accountId: account.id, points: -input.points, type: "REDEEM", note: input.note ?? "Redeem poin" } });
      return tx.loyaltyAccount.update({ where: { id: account.id }, data: { points: { decrement: input.points } } });
    });
    await audit({ userId: req.user?.sub, action: "REDEEM", entity: "LoyaltyAccount", entityId: result.id, after: result, ip: req.ip });
    ok(res, { ...result, tier: tierOf(result.lifetimePoints) });
  }),
);

export default router;
