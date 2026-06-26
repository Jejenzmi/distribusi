import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { ok, asyncHandler } from "../lib/http.js";
import { requirePermission } from "../middleware/auth.js";

const router = Router();

router.get(
  "/users",
  requirePermission("admin.users.read"),
  asyncHandler(async (_req, res) => {
    const rows = await prisma.user.findMany({
      include: { role: true, branch: true },
      orderBy: { createdAt: "asc" },
    });
    ok(res, rows.map((u) => ({ id: u.id, username: u.username, fullName: u.fullName, email: u.email, role: u.role.name, isActive: u.isActive })));
  }),
);

router.get(
  "/roles",
  asyncHandler(async (_req, res) => {
    const rows = await prisma.role.findMany({ include: { permissions: { include: { permission: true } }, _count: { select: { users: true } } } });
    ok(res, rows.map((r) => ({ id: r.id, name: r.name, description: r.description, users: r._count.users, permissions: r.permissions.map((p) => p.permission.code) })));
  }),
);

router.get(
  "/audit",
  requirePermission("admin.audit.read"),
  asyncHandler(async (req, res) => {
    const entity = req.query.entity as string | undefined;
    const rows = await prisma.auditLog.findMany({
      where: { entity: entity || undefined },
      include: { user: { select: { username: true, fullName: true } } },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
    ok(res, rows);
  }),
);

export default router;
