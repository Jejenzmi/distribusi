import { Router } from "express";
import { z } from "zod";
import multer from "multer";
import { crudRouter } from "../lib/crud.js";
import { prisma } from "../lib/prisma.js";
import { ok, asyncHandler, ApiError } from "../lib/http.js";
import { putObject, getObjectStream, storageEnabled } from "../services/storage.js";
import { requirePermission } from "../middleware/auth.js";

const router = Router();

// ── Daftar Harga (price-list per channel + tier qty) ──
router.get(
  "/product-prices",
  asyncHandler(async (req, res) => {
    const rows = await prisma.productPrice.findMany({
      where: { productId: (req.query.productId as string) || undefined },
      include: { product: { select: { name: true, sku: true, salePrice: true } } },
      orderBy: [{ productId: "asc" }, { channel: "asc" }, { minQty: "asc" }],
    });
    ok(res, rows);
  }),
);
const priceSchema = z.object({
  productId: z.string().min(1),
  channel: z.string().nullable().optional(),
  minQty: z.coerce.number().positive().default(1),
  price: z.coerce.number().nonnegative(),
});
router.post(
  "/product-prices",
  requirePermission("master.write"),
  asyncHandler(async (req, res) => {
    const i = priceSchema.parse(req.body);
    const row = await prisma.productPrice.create({ data: { productId: i.productId, channel: i.channel || null, minQty: i.minQty, price: i.price } });
    res.status(201);
    ok(res, row);
  }),
);
router.put(
  "/product-prices/:id",
  requirePermission("master.write"),
  asyncHandler(async (req, res) => {
    const i = priceSchema.partial().parse(req.body);
    const row = await prisma.productPrice.update({ where: { id: req.params.id }, data: { channel: i.channel ?? null, minQty: i.minQty, price: i.price } });
    ok(res, row);
  }),
);
router.delete(
  "/product-prices/:id",
  requirePermission("master.write"),
  asyncHandler(async (req, res) => {
    await prisma.productPrice.delete({ where: { id: req.params.id } });
    ok(res, {});
  }),
);

// ── Promo bonus barang (beli X gratis Y) ──
router.get(
  "/promos",
  asyncHandler(async (_req, res) => {
    const rows = await prisma.promo.findMany({
      include: { buyProduct: { select: { name: true, sku: true } }, bonusProduct: { select: { name: true, sku: true } } },
      orderBy: { createdAt: "desc" },
    });
    ok(res, rows);
  }),
);
const promoSchema = z.object({
  name: z.string().min(1),
  buyProductId: z.string().min(1),
  minQty: z.coerce.number().positive(),
  bonusProductId: z.string().min(1),
  bonusQty: z.coerce.number().positive(),
  channel: z.string().nullable().optional(),
  active: z.boolean().default(true),
  startDate: z.coerce.date().nullable().optional(),
  endDate: z.coerce.date().nullable().optional(),
});
router.post(
  "/promos",
  requirePermission("master.write"),
  asyncHandler(async (req, res) => {
    const i = promoSchema.parse(req.body);
    const row = await prisma.promo.create({ data: { ...i, channel: i.channel || null, startDate: i.startDate || null, endDate: i.endDate || null } });
    res.status(201);
    ok(res, row);
  }),
);
router.put(
  "/promos/:id",
  requirePermission("master.write"),
  asyncHandler(async (req, res) => {
    const i = promoSchema.partial().parse(req.body);
    const row = await prisma.promo.update({ where: { id: req.params.id }, data: { ...i, channel: i.channel ?? undefined, startDate: i.startDate ?? undefined, endDate: i.endDate ?? undefined } });
    ok(res, row);
  }),
);
router.delete(
  "/promos/:id",
  requirePermission("master.write"),
  asyncHandler(async (req, res) => {
    await prisma.promo.delete({ where: { id: req.params.id } });
    ok(res, {});
  }),
);
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024 } });

// ── Foto outlet pelanggan (dari mobile) → MinIO ──
router.post(
  "/customers/:id/photo",
  upload.single("photo"),
  asyncHandler(async (req, res) => {
    if (!req.file) throw ApiError.badRequest("File foto tidak ada");
    if (!storageEnabled) throw ApiError.badRequest("Penyimpanan objek belum aktif");
    const name = `customer/${req.params.id}-${Date.now()}.jpg`;
    await putObject(name, req.file.buffer, req.file.mimetype);
    const c = await prisma.customer.update({ where: { id: req.params.id }, data: { photoUrl: name } });
    ok(res, { photoUrl: c.photoUrl });
  }),
);
router.get(
  "/customers/:id/photo",
  asyncHandler(async (req, res) => {
    const c = await prisma.customer.findUnique({ where: { id: req.params.id } });
    if (!c?.photoUrl) throw ApiError.notFound("Foto tidak ada");
    const stream = await getObjectStream(c.photoUrl);
    res.setHeader("Content-Type", "image/jpeg");
    stream.pipe(res);
  }),
);

const dec = z.coerce.number().nonnegative();

// Kode wilayah (dari master Region) — dipakai Customer & Vendor.
const regionFields = {
  provinceCode: z.string().nullable().optional(),
  regencyCode: z.string().nullable().optional(),
  districtCode: z.string().nullable().optional(),
  villageCode: z.string().nullable().optional(),
};

// ── Konversi satuan berjenjang per produk ──
router.get(
  "/products/:id/uoms",
  asyncHandler(async (req, res) => {
    const product = await prisma.product.findUnique({
      where: { id: req.params.id },
      include: { uom: true, uoms: { include: { uom: true } } },
    });
    if (!product) throw ApiError.notFound("Produk tidak ditemukan");
    // Pastikan satuan dasar selalu ada di daftar (factor 1).
    const hasBase = product.uoms.some((u) => u.uomId === product.uomId);
    const rows = [
      ...(hasBase ? [] : [{ id: "base", uomId: product.uomId, uom: product.uom, factorToBase: "1", isBase: true }]),
      ...product.uoms,
    ];
    ok(res, { product: { id: product.id, name: product.name, baseUomId: product.uomId, baseUom: product.uom }, uoms: rows });
  }),
);

const uomSetSchema = z.object({
  uoms: z.array(z.object({ uomId: z.string().min(1), factorToBase: z.coerce.number().positive() })).min(1),
});
router.put(
  "/products/:id/uoms",
  asyncHandler(async (req, res) => {
    const input = uomSetSchema.parse(req.body);
    const product = await prisma.product.findUnique({ where: { id: req.params.id } });
    if (!product) throw ApiError.notFound("Produk tidak ditemukan");

    await prisma.$transaction(async (tx) => {
      // Hapus konversi non-dasar lama, tulis ulang (kecuali satuan dasar).
      await tx.productUom.deleteMany({ where: { productId: product.id } });
      for (const u of input.uoms) {
        if (u.uomId === product.uomId) continue; // satuan dasar implisit
        await tx.productUom.create({
          data: { productId: product.id, uomId: u.uomId, factorToBase: u.factorToBase, isBase: false },
        });
      }
    });
    const rows = await prisma.productUom.findMany({ where: { productId: product.id }, include: { uom: true } });
    ok(res, rows);
  }),
);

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
    searchFields: ["sku", "name", "barcode"],
    include: { category: true, uom: true, principal: true },
    createSchema: z.object({
      sku: z.string().min(1),
      barcode: z.string().nullable().optional(),
      name: z.string().min(1),
      categoryId: z.string().optional(),
      principalId: z.string().nullable().optional(),
      brand: z.string().nullable().optional(),
      uomId: z.string().min(1),
      costPrice: dec.optional(),
      salePrice: dec.optional(),
      minStock: dec.optional(),
      trackExpiry: z.boolean().optional(),
    }),
    updateSchema: z.object({
      name: z.string().min(1).optional(),
      barcode: z.string().nullable().optional(),
      categoryId: z.string().nullish(),
      principalId: z.string().nullable().optional(),
      brand: z.string().nullable().optional(),
      uomId: z.string().optional(),
      costPrice: dec.optional(),
      salePrice: dec.optional(),
      minStock: dec.optional(),
      trackExpiry: z.boolean().optional(),
      isActive: z.boolean().optional(),
    }),
  }),
);

// Isolasi per cabang: user ber-branchId & bukan admin hanya lihat data cabangnya.
const branchScope = (field: string) => (req: any) =>
  req.user?.role !== "admin" && req.user?.branchId ? { [field]: req.user.branchId } : {};

// ── Customers ──
router.use(
  "/customers",
  crudRouter({
    model: "customer",
    entity: "Customer",
    searchFields: ["code", "name", "phone"],
    scope: branchScope("branchId"),
    createSchema: z.object({
      code: z.string().min(1),
      name: z.string().min(1),
      phone: z.string().optional(),
      email: z.string().email().optional().or(z.literal("")),
      address: z.string().optional(),
      npwp: z.string().optional(),
      channel: z.string().nullable().optional(),
      branchId: z.string().nullable().optional(),
      paymentTermDays: z.coerce.number().int().optional(),
      lat: z.coerce.number().nullable().optional(),
      lng: z.coerce.number().nullable().optional(),
      creditLimit: dec.optional(),
      ...regionFields,
    }),
    updateSchema: z.object({
      name: z.string().min(1).optional(),
      phone: z.string().optional(),
      email: z.string().optional(),
      address: z.string().optional(),
      npwp: z.string().optional(),
      channel: z.string().nullable().optional(),
      branchId: z.string().nullable().optional(),
      paymentTermDays: z.coerce.number().int().optional(),
      lat: z.coerce.number().nullable().optional(),
      lng: z.coerce.number().nullable().optional(),
      creditLimit: dec.optional(),
      isActive: z.boolean().optional(),
      ...regionFields,
    }),
  }),
);

// ── Transporter (vendor berjenis forwarder/angkutan) untuk pilihan Logistik ──
router.get(
  "/transporters",
  asyncHandler(async (_req, res) => {
    const rows = await prisma.vendor.findMany({ where: { isTransporter: true, isActive: true }, orderBy: { name: "asc" } });
    ok(res, rows);
  }),
);

// ── Prinsipal (pemilik merek/produsen yang produknya didistribusikan DBM) ──
router.get(
  "/principals",
  asyncHandler(async (_req, res) => {
    const rows = await prisma.vendor.findMany({
      where: { isPrincipal: true, isActive: true },
      orderBy: { name: "asc" },
      include: { _count: { select: { principalProducts: true } } },
    });
    ok(res, rows.map((v) => ({ ...v, productCount: v._count.principalProducts })));
  }),
);

// ── Cari produk by barcode (untuk barcode scanner) ──
router.get(
  "/products/by-barcode/:code",
  asyncHandler(async (req, res) => {
    const code = req.params.code.trim();
    const p = await prisma.product.findFirst({
      where: { OR: [{ barcode: code }, { sku: code }] },
      include: { category: true, uom: true, principal: true, stock: { include: { warehouse: true } } },
    });
    if (!p) throw ApiError.notFound("Produk dengan barcode/SKU itu tidak ditemukan");
    ok(res, p);
  }),
);

// ── Impor produk massal (katalog prinsipal) — upsert by SKU ──
const importSchema = z.object({
  principalId: z.string().optional(),
  items: z.array(z.object({
    sku: z.string().min(1),
    barcode: z.string().optional(),
    name: z.string().min(1),
    brand: z.string().optional(),
    uomCode: z.string().optional(), // kode satuan dasar (mis. PCS); fallback ke satuan pertama
    costPrice: z.coerce.number().nonnegative().optional(),
    salePrice: z.coerce.number().nonnegative().optional(),
    minStock: z.coerce.number().nonnegative().optional(),
  })).min(1),
});
router.post(
  "/products/import",
  asyncHandler(async (req, res) => {
    const input = importSchema.parse(req.body);
    const uoms = await prisma.uom.findMany();
    const defaultUom = uoms[0];
    if (!defaultUom) throw ApiError.badRequest("Master Satuan (UoM) kosong — buat satuan dasar dulu");

    let created = 0;
    let updated = 0;
    for (const it of input.items) {
      const uom = uoms.find((u) => u.code.toLowerCase() === (it.uomCode ?? "").toLowerCase()) ?? defaultUom;
      const data = {
        name: it.name,
        barcode: it.barcode || null,
        brand: it.brand ?? null,
        principalId: input.principalId ?? null,
        costPrice: it.costPrice ?? 0,
        salePrice: it.salePrice ?? 0,
        minStock: it.minStock ?? 0,
      };
      const existing = await prisma.product.findUnique({ where: { sku: it.sku } });
      if (existing) {
        await prisma.product.update({ where: { sku: it.sku }, data });
        updated++;
      } else {
        await prisma.product.create({ data: { sku: it.sku, uomId: uom.id, ...data } });
        created++;
      }
    }
    ok(res, { created, updated, total: input.items.length });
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
      isTransporter: z.boolean().optional(),
      isPrincipal: z.boolean().optional(),
      paymentTermDays: z.coerce.number().int().optional(),
      ...regionFields,
    }),
    updateSchema: z.object({
      name: z.string().min(1).optional(),
      phone: z.string().optional(),
      email: z.string().optional(),
      address: z.string().optional(),
      npwp: z.string().optional(),
      isActive: z.boolean().optional(),
      isTransporter: z.boolean().optional(),
      isPrincipal: z.boolean().optional(),
      paymentTermDays: z.coerce.number().int().optional(),
      ...regionFields,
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
    scope: branchScope("branchId"),
    createSchema: z.object({ code: z.string().min(1), name: z.string().min(1), branchId: z.string().min(1) }),
    updateSchema: z.object({ name: z.string().min(1).optional(), branchId: z.string().optional(), isActive: z.boolean().optional() }),
  }),
);

export default router;
