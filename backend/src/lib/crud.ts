import { Router } from "express";
import { z } from "zod";
import { prisma } from "./prisma.js";
import { ok, asyncHandler, ApiError } from "./http.js";
import { audit } from "./audit.js";

type Delegate = {
  findMany: (args: any) => Promise<any[]>;
  count: (args: any) => Promise<number>;
  findUnique: (args: any) => Promise<any>;
  create: (args: any) => Promise<any>;
  update: (args: any) => Promise<any>;
};

/**
 * Build a standard list/get/create/update router for a simple master entity.
 * Search runs across `searchFields` (case-insensitive contains).
 */
export function crudRouter(opts: {
  model: keyof typeof prisma;
  entity: string;
  createSchema: z.ZodType<any>;
  updateSchema: z.ZodType<any>;
  searchFields?: string[];
  include?: Record<string, unknown>;
  orderBy?: Record<string, "asc" | "desc">;
  scope?: (req: any) => Record<string, unknown>; // filter per-request (mis. isolasi per cabang)
}) {
  const router = Router();
  const delegate = () => prisma[opts.model] as unknown as Delegate;

  router.get(
    "/",
    asyncHandler(async (req, res) => {
      const page = Math.max(1, Number(req.query.page ?? 1));
      const pageSize = Math.min(200, Number(req.query.pageSize ?? 50));
      const q = (req.query.q as string)?.trim();
      const scope = opts.scope?.(req) ?? {};
      const where =
        q && opts.searchFields?.length
          ? { AND: [scope, { OR: opts.searchFields.map((f) => ({ [f]: { contains: q, mode: "insensitive" } })) }] }
          : scope;
      const [rows, total] = await Promise.all([
        delegate().findMany({
          where,
          include: opts.include,
          orderBy: opts.orderBy ?? { createdAt: "desc" },
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        delegate().count({ where }),
      ]);
      ok(res, rows, { page, pageSize, total });
    }),
  );

  router.get(
    "/:id",
    asyncHandler(async (req, res) => {
      const row = await delegate().findUnique({ where: { id: req.params.id }, include: opts.include });
      if (!row) throw ApiError.notFound(`${opts.entity} not found`);
      ok(res, row);
    }),
  );

  router.post(
    "/",
    asyncHandler(async (req, res) => {
      const data = opts.createSchema.parse(req.body);
      const row = await delegate().create({ data, include: opts.include });
      await audit({ userId: req.user?.sub, action: "CREATE", entity: opts.entity, entityId: row.id, after: row, ip: req.ip });
      res.status(201);
      ok(res, row);
    }),
  );

  router.put(
    "/:id",
    asyncHandler(async (req, res) => {
      const data = opts.updateSchema.parse(req.body);
      const before = await delegate().findUnique({ where: { id: req.params.id } });
      if (!before) throw ApiError.notFound(`${opts.entity} not found`);
      const row = await delegate().update({ where: { id: req.params.id }, data, include: opts.include });
      await audit({ userId: req.user?.sub, action: "UPDATE", entity: opts.entity, entityId: row.id, before, after: row, ip: req.ip });
      ok(res, row);
    }),
  );

  return router;
}
