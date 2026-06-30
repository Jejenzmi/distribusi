import { Router } from "express";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { prisma } from "../lib/prisma.js";
import { ok, asyncHandler, ApiError } from "../lib/http.js";
import { signAccess, signRefresh, verifyRefresh } from "../lib/jwt.js";
import { authenticate } from "../middleware/auth.js";
import { audit } from "../lib/audit.js";

const router = Router();

const loginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

async function buildPayload(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { role: { include: { permissions: { include: { permission: true } } } } },
  });
  if (!user || !user.isActive) throw ApiError.unauthorized("User inactive");
  const permissions = user.role.permissions.map((rp) => rp.permission.code);
  return { user, payload: { sub: user.id, username: user.username, role: user.role.name, permissions, salesmanId: user.salesmanId, branchId: user.branchId } };
}

router.post(
  "/login",
  asyncHandler(async (req, res) => {
    const { username, password } = loginSchema.parse(req.body);
    const user = await prisma.user.findUnique({ where: { username } });
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      throw ApiError.unauthorized("Username atau password salah");
    }
    if (!user.isActive) throw ApiError.unauthorized("Akun nonaktif");
    const { payload } = await buildPayload(user.id);
    await audit({ userId: user.id, action: "LOGIN", entity: "User", entityId: user.id, ip: req.ip });
    ok(res, {
      accessToken: signAccess(payload),
      refreshToken: signRefresh(user.id),
      user: { id: user.id, username: user.username, fullName: user.fullName, role: payload.role, permissions: payload.permissions, salesmanId: user.salesmanId },
    });
  }),
);

router.post(
  "/refresh",
  asyncHandler(async (req, res) => {
    const token = z.object({ refreshToken: z.string() }).parse(req.body).refreshToken;
    let sub: string;
    try {
      sub = verifyRefresh(token).sub;
    } catch {
      throw ApiError.unauthorized("Refresh token invalid");
    }
    const { payload } = await buildPayload(sub);
    ok(res, { accessToken: signAccess(payload), refreshToken: signRefresh(sub) });
  }),
);

router.get(
  "/me",
  authenticate,
  asyncHandler(async (req, res) => {
    const { user, payload } = await buildPayload(req.user!.sub);
    ok(res, {
      id: user.id,
      username: user.username,
      fullName: user.fullName,
      email: user.email,
      role: payload.role,
      permissions: payload.permissions,
      salesmanId: user.salesmanId,
    });
  }),
);

export default router;
