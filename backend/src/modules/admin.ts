import { Router } from "express";
import { z } from "zod";
import multer from "multer";
import bcrypt from "bcryptjs";
import { prisma } from "../lib/prisma.js";
import { ok, asyncHandler, ApiError } from "../lib/http.js";
import { requirePermission } from "../middleware/auth.js";
import { putObject, getObjectStream, storageEnabled } from "../services/storage.js";
import { audit } from "../lib/audit.js";

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024 } });

router.get(
  "/users",
  requirePermission("admin.users.read"),
  asyncHandler(async (_req, res) => {
    const rows = await prisma.user.findMany({
      include: { role: true, branch: true, salesman: { select: { id: true, supervisorId: true } } },
      orderBy: { createdAt: "asc" },
    });
    ok(res, rows.map((u) => ({
      id: u.id, username: u.username, fullName: u.fullName, email: u.email, phone: u.phone, address: u.address,
      position: u.position, photoUrl: u.photoUrl, roleId: u.roleId, role: u.role.name,
      branchId: u.branchId, branch: u.branch?.name ?? null, isActive: u.isActive,
      salesmanId: u.salesmanId, supervisorId: u.salesman?.supervisorId ?? null,
    })));
  }),
);

const userSchema = z.object({
  username: z.string().min(3),
  fullName: z.string().min(1),
  email: z.string().email().optional().or(z.literal("")),
  phone: z.string().optional(),
  address: z.string().optional(),
  position: z.string().optional(),
  roleId: z.string().min(1),
  branchId: z.string().nullable().optional(),
  isActive: z.boolean().optional(),
  password: z.string().min(6).optional(),
  supervisorId: z.string().nullable().optional(), // SPV utk user salesman
});

router.post(
  "/users",
  requirePermission("admin.users.write"),
  asyncHandler(async (req, res) => {
    const input = userSchema.parse(req.body);
    if (!input.password) throw ApiError.badRequest("Password wajib diisi (min 6 karakter)");
    if (await prisma.user.findUnique({ where: { username: input.username } })) throw ApiError.badRequest("Username sudah dipakai");
    // Jika role = salesman, buat & tautkan entitas Salesman otomatis (agar SFA langsung berfungsi).
    const role = await prisma.role.findUnique({ where: { id: input.roleId } });
    let salesmanId: string | undefined;
    if (role?.name === "salesman") {
      const n = await prisma.salesman.count();
      const code = `SLS-${String(n + 1).padStart(4, "0")}`;
      const sm = await prisma.salesman.create({ data: { code, name: input.fullName, phone: input.phone, supervisorId: input.supervisorId || null } });
      salesmanId = sm.id;
    }
    const u = await prisma.user.create({
      data: {
        username: input.username, fullName: input.fullName, email: input.email || null, phone: input.phone, address: input.address,
        position: input.position, roleId: input.roleId, branchId: input.branchId || null, salesmanId,
        passwordHash: await bcrypt.hash(input.password, 10), isActive: input.isActive ?? true,
      },
    });
    await audit({ userId: req.user?.sub, action: "CREATE", entity: "User", entityId: u.id, ip: req.ip });
    res.status(201);
    ok(res, { id: u.id });
  }),
);

router.put(
  "/users/:id",
  requirePermission("admin.users.write"),
  asyncHandler(async (req, res) => {
    const input = userSchema.partial().parse(req.body);
    const data: any = {
      fullName: input.fullName, email: input.email || null, phone: input.phone, address: input.address,
      position: input.position, roleId: input.roleId, branchId: input.branchId || null, isActive: input.isActive,
    };
    if (input.password) data.passwordHash = await bcrypt.hash(input.password, 10);
    const u = await prisma.user.update({ where: { id: req.params.id }, data });
    // Assign salesman ke SPV (supervisorId disimpan di entitas Salesman yg ter-link user ini).
    if (input.supervisorId !== undefined && u.salesmanId) {
      await prisma.salesman.update({ where: { id: u.salesmanId }, data: { supervisorId: input.supervisorId || null } });
    }
    await audit({ userId: req.user?.sub, action: "UPDATE", entity: "User", entityId: u.id, ip: req.ip });
    ok(res, { id: u.id });
  }),
);

router.post(
  "/users/:id/photo",
  requirePermission("admin.users.write"),
  upload.single("photo"),
  asyncHandler(async (req, res) => {
    if (!req.file) throw ApiError.badRequest("File foto tidak ada");
    if (!storageEnabled) throw ApiError.badRequest("Penyimpanan objek belum aktif");
    const name = `user/${req.params.id}-${Date.now()}.jpg`;
    await putObject(name, req.file.buffer, req.file.mimetype);
    await prisma.user.update({ where: { id: req.params.id }, data: { photoUrl: name } });
    ok(res, { photoUrl: name });
  }),
);
router.get(
  "/users/:id/photo",
  asyncHandler(async (req, res) => {
    const u = await prisma.user.findUnique({ where: { id: req.params.id } });
    if (!u?.photoUrl) throw ApiError.notFound("Foto tidak ada");
    const stream = await getObjectStream(u.photoUrl);
    res.setHeader("Content-Type", "image/jpeg");
    stream.pipe(res);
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
