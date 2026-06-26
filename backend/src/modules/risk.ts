import { Router } from "express";
import { z } from "zod";
import { ok, asyncHandler, ApiError } from "../lib/http.js";
import { prisma } from "../lib/prisma.js";
import { allCreditProfiles, creditProfile, creditCheck } from "../services/risk.js";

const router = Router();

// Credit scoring dashboard — riskiest customers first, with portfolio summary.
router.get(
  "/customers",
  asyncHandler(async (_req, res) => {
    const profiles = await allCreditProfiles();
    const summary = {
      totalCustomers: profiles.length,
      totalOutstanding: profiles.reduce((s, p) => s + p.outstanding, 0),
      totalOverdue: profiles.reduce((s, p) => s + p.overdueAmount, 0),
      high: profiles.filter((p) => p.riskClass === "HIGH").length,
      medium: profiles.filter((p) => p.riskClass === "MEDIUM").length,
      low: profiles.filter((p) => p.riskClass === "LOW").length,
    };
    ok(res, profiles, summary);
  }),
);

router.get(
  "/customers/:id",
  asyncHandler(async (req, res) => {
    const profile = await creditProfile(req.params.id);
    if (!profile) throw ApiError.notFound("Pelanggan tidak ditemukan");
    ok(res, profile);
  }),
);

// Pre-check before creating/confirming an order.
router.get(
  "/check",
  asyncHandler(async (req, res) => {
    const { customerId, amount } = z
      .object({ customerId: z.string().min(1), amount: z.coerce.number().nonnegative() })
      .parse(req.query);
    const result = await creditCheck(prisma, customerId, amount);
    ok(res, result);
  }),
);

export default router;
