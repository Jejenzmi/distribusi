import { Router } from "express";
import type { Request, Response, NextFunction } from "express";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { prisma } from "../lib/prisma.js";
import { ok, asyncHandler, ApiError } from "../lib/http.js";
import { signPortal, verifyPortal, type PortalTokenPayload } from "../lib/jwt.js";
import { audit } from "../lib/audit.js";

const router = Router();

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      portal?: PortalTokenPayload;
    }
  }
}

// ── Public: portal login ──
router.post(
  "/login",
  asyncHandler(async (req, res) => {
    const { username, password } = z.object({ username: z.string().min(1), password: z.string().min(1) }).parse(req.body);
    const user = await prisma.portalUser.findUnique({ where: { username } });
    if (!user || !user.isActive || !(await bcrypt.compare(password, user.passwordHash))) {
      throw ApiError.unauthorized("Username atau password salah");
    }
    const partnerId = (user.partnerType === "CUSTOMER" ? user.customerId : user.vendorId) ?? "";
    const partner = user.partnerType === "CUSTOMER"
      ? await prisma.customer.findUnique({ where: { id: partnerId } })
      : await prisma.vendor.findUnique({ where: { id: partnerId } });
    if (!partner) throw ApiError.unauthorized("Mitra tidak ditemukan");

    const token = signPortal({ sub: user.id, kind: "portal", partnerType: user.partnerType, partnerId, name: partner.name });
    await audit({ action: "PORTAL_LOGIN", entity: "PortalUser", entityId: user.id, ip: req.ip });
    ok(res, { token, partner: { type: user.partnerType, name: partner.name, code: (partner as any).code } });
  }),
);

// ── Portal auth guard ──
function portalAuth(req: Request, _res: Response, next: NextFunction) {
  const h = req.headers.authorization;
  if (!h?.startsWith("Bearer ")) throw ApiError.unauthorized("Token portal tidak ada");
  try {
    req.portal = verifyPortal(h.slice(7));
    next();
  } catch {
    throw ApiError.unauthorized("Token portal tidak valid");
  }
}
router.use(portalAuth);

const isCustomer = (req: Request) => req.portal!.partnerType === "CUSTOMER";

router.get(
  "/me",
  asyncHandler(async (req, res) => {
    ok(res, { name: req.portal!.name, partnerType: req.portal!.partnerType });
  }),
);

// ── Ringkasan ──
router.get(
  "/summary",
  asyncHandler(async (req, res) => {
    const p = req.portal!;
    if (p.partnerType === "CUSTOMER") {
      const [orders, invoices, shipments, loyalty] = await Promise.all([
        prisma.salesOrder.count({ where: { customerId: p.partnerId } }),
        prisma.invoice.findMany({ where: { customerId: p.partnerId } }),
        prisma.shipment.count({ where: { customerId: p.partnerId } }),
        prisma.loyaltyAccount.findUnique({ where: { customerId: p.partnerId } }),
      ]);
      const outstanding = invoices.reduce((s, i) => s + (Number(i.total) - Number(i.paidAmount) - Number(i.creditedAmount)), 0);
      ok(res, { partnerType: "CUSTOMER", orderCount: orders, invoiceCount: invoices.length, shipmentCount: shipments, outstanding, loyaltyPoints: loyalty?.points ?? 0 });
    } else {
      const [orders, bills] = await Promise.all([
        prisma.purchaseOrder.count({ where: { vendorId: p.partnerId } }),
        prisma.bill.findMany({ where: { vendorId: p.partnerId } }),
      ]);
      const outstanding = bills.reduce((s, b) => s + (Number(b.total) - Number(b.paidAmount)), 0);
      ok(res, { partnerType: "VENDOR", orderCount: orders, billCount: bills.length, outstanding });
    }
  }),
);

// ── Pesanan (SO untuk customer / PO untuk vendor) ──
router.get(
  "/orders",
  asyncHandler(async (req, res) => {
    const p = req.portal!;
    if (isCustomer(req)) {
      const rows = await prisma.salesOrder.findMany({ where: { customerId: p.partnerId }, include: { items: true, invoice: true }, orderBy: { createdAt: "desc" }, take: 100 });
      ok(res, rows);
    } else {
      const rows = await prisma.purchaseOrder.findMany({ where: { vendorId: p.partnerId }, include: { items: true, bill: true }, orderBy: { createdAt: "desc" }, take: 100 });
      ok(res, rows);
    }
  }),
);

// ── Tagihan (invoice AR untuk customer / bill AP untuk vendor) ──
router.get(
  "/invoices",
  asyncHandler(async (req, res) => {
    const p = req.portal!;
    if (isCustomer(req)) {
      ok(res, await prisma.invoice.findMany({ where: { customerId: p.partnerId }, orderBy: { createdAt: "desc" } }));
    } else {
      ok(res, await prisma.bill.findMany({ where: { vendorId: p.partnerId }, orderBy: { createdAt: "desc" } }));
    }
  }),
);

// ── Pengiriman (customer saja) ──
router.get(
  "/shipments",
  asyncHandler(async (req, res) => {
    if (!isCustomer(req)) return ok(res, []);
    const rows = await prisma.shipment.findMany({ where: { customerId: req.portal!.partnerId }, include: { salesOrder: { select: { number: true } } }, orderBy: { createdAt: "desc" }, take: 50 });
    ok(res, rows);
  }),
);

export default router;
