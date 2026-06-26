import { Router } from "express";
import { z } from "zod";
import { crudRouter } from "../lib/crud.js";

const router = Router();

const dec = z.coerce.number().nonnegative();

// ── Categories ──
router.use(
  "/categories",
  crudRouter({
    model: "productCategory",
    entity: "ProductCategory",
    searchFields: ["code", "name"],
    orderBy: { code: "asc" },
    createSchema: z.object({ code: z.string().min(1), name: z.string().min(1) }),
    updateSchema: z.object({ name: z.string().min(1) }),
  }),
);

// ── Units of measure ──
router.use(
  "/uoms",
  crudRouter({
    model: "uom",
    entity: "Uom",
    searchFields: ["code", "name"],
    orderBy: { code: "asc" },
    createSchema: z.object({ code: z.string().min(1), name: z.string().min(1) }),
    updateSchema: z.object({ name: z.string().min(1) }),
  }),
);

// ── Products ──
router.use(
  "/products",
  crudRouter({
    model: "product",
    entity: "Product",
    searchFields: ["sku", "name"],
    include: { category: true, uom: true },
    createSchema: z.object({
      sku: z.string().min(1),
      name: z.string().min(1),
      categoryId: z.string().optional(),
      uomId: z.string().min(1),
      costPrice: dec.optional(),
      salePrice: dec.optional(),
      minStock: dec.optional(),
    }),
    updateSchema: z.object({
      name: z.string().min(1).optional(),
      categoryId: z.string().nullish(),
      uomId: z.string().optional(),
      costPrice: dec.optional(),
      salePrice: dec.optional(),
      minStock: dec.optional(),
      isActive: z.boolean().optional(),
    }),
  }),
);

// ── Customers ──
router.use(
  "/customers",
  crudRouter({
    model: "customer",
    entity: "Customer",
    searchFields: ["code", "name", "phone"],
    createSchema: z.object({
      code: z.string().min(1),
      name: z.string().min(1),
      phone: z.string().optional(),
      email: z.string().email().optional().or(z.literal("")),
      address: z.string().optional(),
      npwp: z.string().optional(),
      creditLimit: dec.optional(),
    }),
    updateSchema: z.object({
      name: z.string().min(1).optional(),
      phone: z.string().optional(),
      email: z.string().optional(),
      address: z.string().optional(),
      npwp: z.string().optional(),
      creditLimit: dec.optional(),
      isActive: z.boolean().optional(),
    }),
  }),
);

// ── Vendors ──
router.use(
  "/vendors",
  crudRouter({
    model: "vendor",
    entity: "Vendor",
    searchFields: ["code", "name", "phone"],
    createSchema: z.object({
      code: z.string().min(1),
      name: z.string().min(1),
      phone: z.string().optional(),
      email: z.string().email().optional().or(z.literal("")),
      address: z.string().optional(),
      npwp: z.string().optional(),
    }),
    updateSchema: z.object({
      name: z.string().min(1).optional(),
      phone: z.string().optional(),
      email: z.string().optional(),
      address: z.string().optional(),
      npwp: z.string().optional(),
      isActive: z.boolean().optional(),
    }),
  }),
);

// ── Branches ──
router.use(
  "/branches",
  crudRouter({
    model: "branch",
    entity: "Branch",
    searchFields: ["code", "name"],
    orderBy: { code: "asc" },
    createSchema: z.object({ code: z.string().min(1), name: z.string().min(1), address: z.string().optional() }),
    updateSchema: z.object({ name: z.string().min(1).optional(), address: z.string().optional(), isActive: z.boolean().optional() }),
  }),
);

// ── Warehouses ──
router.use(
  "/warehouses",
  crudRouter({
    model: "warehouse",
    entity: "Warehouse",
    searchFields: ["code", "name"],
    orderBy: { code: "asc" },
    include: { branch: true },
    createSchema: z.object({ code: z.string().min(1), name: z.string().min(1), branchId: z.string().min(1) }),
    updateSchema: z.object({ name: z.string().min(1).optional(), branchId: z.string().optional(), isActive: z.boolean().optional() }),
  }),
);

export default router;
