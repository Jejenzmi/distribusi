import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

// Permission catalog (admin role implicitly has all).
const PERMISSIONS = [
  "master.read", "master.write",
  "inventory.read", "inventory.write",
  "sales.read", "sales.write",
  "purchasing.read", "purchasing.write",
  "finance.read", "finance.write",
  "reports.read",
  "finance.correction.approve", "purchasing.requisition.approve", // hak persetujuan (atasan)
  "admin.users.read", "admin.users.write", "admin.audit.read",
];

const CHART_OF_ACCOUNTS = [
  { code: "1-1000", name: "Kas & Bank", type: "ASSET" },
  { code: "1-1200", name: "Piutang Usaha", type: "ASSET" },
  { code: "1-1300", name: "Persediaan Barang", type: "ASSET" },
  { code: "1-1350", name: "Persediaan Dalam Perjalanan", type: "ASSET" },
  { code: "1-1400", name: "PPN Masukan", type: "ASSET" },
  { code: "2-1000", name: "Hutang Usaha", type: "LIABILITY" },
  { code: "2-2000", name: "PPN Keluaran", type: "LIABILITY" },
  { code: "3-1000", name: "Modal", type: "EQUITY" },
  { code: "3-2000", name: "Laba Ditahan", type: "EQUITY" },
  { code: "4-1000", name: "Pendapatan Penjualan", type: "REVENUE" },
  { code: "4-2000", name: "Retur Penjualan", type: "REVENUE" },
  { code: "1-1500", name: "Aset Tetap", type: "ASSET" },
  { code: "1-1600", name: "Akumulasi Penyusutan", type: "ASSET" },
  { code: "5-1000", name: "Harga Pokok Penjualan", type: "EXPENSE" },
  { code: "6-1000", name: "Beban Operasional", type: "EXPENSE" },
  { code: "6-1100", name: "Beban Ongkos Kirim", type: "EXPENSE" },
  { code: "6-2000", name: "Beban Penyusutan", type: "EXPENSE" },
] as const;

async function main() {
  console.log("Seeding...");

  // Permissions
  for (const code of PERMISSIONS) {
    await prisma.permission.upsert({ where: { code }, create: { code }, update: {} });
  }
  const allPerms = await prisma.permission.findMany();

  // Roles
  const adminRole = await prisma.role.upsert({
    where: { name: "admin" },
    create: { name: "admin", description: "Administrator (full access)" },
    update: {},
  });
  const staffRole = await prisma.role.upsert({
    where: { name: "staff" },
    create: { name: "staff", description: "Operasional" },
    update: {},
  });
  const salesmanRole = await prisma.role.upsert({
    where: { name: "salesman" },
    create: { name: "salesman", description: "Sales lapangan (akses terbatas: SFA & penjualan sendiri)" },
    update: {},
  });
  // Manager/Atasan: di atas staff — bisa MENYETUJUI (koreksi jurnal, PR) + akses operasional & keuangan.
  const managerRole = await prisma.role.upsert({
    where: { name: "manager" },
    create: { name: "manager", description: "Manajer/Atasan (persetujuan koreksi & PR)" },
    update: { description: "Manajer/Atasan (persetujuan koreksi & PR)" },
  });

  // Hierarki akses: admin > manager > staff > salesman
  // staff (operasional): mengajukan, input transaksi — TANPA hak approve
  const staffCodes = new Set(["master.read", "inventory.read", "inventory.write", "sales.read", "sales.write", "purchasing.read", "purchasing.write", "finance.read", "reports.read"]);
  // manager (atasan): semua staff + finance.write + hak APPROVE
  const managerCodes = new Set([...staffCodes, "master.write", "finance.write", "finance.correction.approve", "purchasing.requisition.approve"]);
  // salesman: hanya penjualan + lihat master produk
  const salesmanCodes = new Set(["master.read", "sales.read", "sales.write"]);
  const grant = async (roleId: string, codes: Set<string>) => {
    for (const p of allPerms) {
      if (!codes.has(p.code)) continue;
      await prisma.rolePermission.upsert({ where: { roleId_permissionId: { roleId, permissionId: p.id } }, create: { roleId, permissionId: p.id }, update: {} });
    }
  };
  for (const p of allPerms) {
    await prisma.rolePermission.upsert({ where: { roleId_permissionId: { roleId: adminRole.id, permissionId: p.id } }, create: { roleId: adminRole.id, permissionId: p.id }, update: {} });
  }
  await grant(managerRole.id, managerCodes);
  await grant(staffRole.id, staffCodes);
  await grant(salesmanRole.id, salesmanCodes);

  // Branch + Warehouses
  const branch = await prisma.branch.upsert({
    where: { code: "HO" },
    create: { code: "HO", name: "Kantor Pusat Jakarta", address: "Jl. Rawaterate 1 No. 6, Pulogadung, Jakarta Timur", isCentral: true },
    update: { isCentral: true },
  });
  const whMain = await prisma.warehouse.upsert({
    where: { code: "WH-01" },
    create: { code: "WH-01", name: "Gudang Pusat (DC)", branchId: branch.id },
    update: { name: "Gudang Pusat (DC)" },
  });
  await prisma.warehouse.upsert({
    where: { code: "WH-02" },
    create: { code: "WH-02", name: "Gudang Transit", branchId: branch.id },
    update: {},
  });

  // 17 cabang regional di seluruh Indonesia (total 18 dengan pusat), masing-masing 1 gudang
  const REGIONAL = [
    "Bandung", "Semarang", "Surabaya", "Yogyakarta", "Medan", "Palembang",
    "Pekanbaru", "Makassar", "Manado", "Denpasar", "Balikpapan", "Banjarmasin",
    "Pontianak", "Batam", "Lampung", "Padang", "Malang",
  ];
  const branchWarehouses: Record<string, string> = {};
  for (let i = 0; i < REGIONAL.length; i++) {
    const city = REGIONAL[i];
    const code = `CB-${String(i + 1).padStart(2, "0")}`;
    const b = await prisma.branch.upsert({
      where: { code },
      create: { code, name: `Cabang ${city}`, address: city },
      update: {},
    });
    const wcode = `WH-${city.substring(0, 3).toUpperCase()}`;
    const w = await prisma.warehouse.upsert({
      where: { code: wcode },
      create: { code: wcode, name: `Gudang Cabang ${city}`, branchId: b.id },
      update: {},
    });
    branchWarehouses[city] = w.id;
  }

  // Users
  const passwordHash = await bcrypt.hash("admin123", 10);
  await prisma.user.upsert({
    where: { username: "admin" },
    create: { username: "admin", fullName: "Administrator", email: "admin@erp.local", passwordHash, roleId: adminRole.id, branchId: branch.id },
    update: { passwordHash, roleId: adminRole.id },
  });
  await prisma.user.upsert({
    where: { username: "manager" },
    create: { username: "manager", fullName: "Manajer Operasional", email: "manager@erp.local", passwordHash: await bcrypt.hash("manager123", 10), roleId: managerRole.id, branchId: branch.id },
    update: { roleId: managerRole.id },
  });
  await prisma.user.upsert({
    where: { username: "staff" },
    create: { username: "staff", fullName: "Staff Operasional", email: "staff@erp.local", passwordHash: await bcrypt.hash("staff123", 10), roleId: staffRole.id, branchId: branch.id },
    update: {},
  });

  // Chart of accounts
  for (const a of CHART_OF_ACCOUNTS) {
    await prisma.account.upsert({ where: { code: a.code }, create: a as any, update: {} });
  }

  // UoM + Categories
  const uomPcs = await prisma.uom.upsert({ where: { code: "PCS" }, create: { code: "PCS", name: "Pieces" }, update: {} });
  const uomBox = await prisma.uom.upsert({ where: { code: "BOX" }, create: { code: "BOX", name: "Box" }, update: {} });
  const uomSatuan = await prisma.uom.upsert({ where: { code: "SATUAN" }, create: { code: "SATUAN", name: "Satuan Isi" }, update: {} });
  const uomBotol = await prisma.uom.upsert({ where: { code: "BOTOL" }, create: { code: "BOTOL", name: "Botol" }, update: {} });
  const uomKarton = await prisma.uom.upsert({ where: { code: "KARTON" }, create: { code: "KARTON", name: "Karton" }, update: {} });
  const catFmcg = await prisma.productCategory.upsert({ where: { code: "FMCG" }, create: { code: "FMCG", name: "Fast Moving Consumer Goods" }, update: {} });
  const catFarma = await prisma.productCategory.upsert({ where: { code: "FARMA" }, create: { code: "FARMA", name: "Farmasi & Kesehatan" }, update: {} });

  // Products
  const products = [
    { sku: "SKU-001", name: "Sabun Mandi 100gr", categoryId: catFmcg.id, uomId: uomPcs.id, costPrice: 3000, salePrice: 4500, minStock: 100 },
    { sku: "SKU-002", name: "Pasta Gigi 75gr", categoryId: catFmcg.id, uomId: uomPcs.id, costPrice: 8000, salePrice: 12000, minStock: 80 },
    { sku: "SKU-003", name: "Vitamin C 1000mg (Box)", categoryId: catFarma.id, uomId: uomBox.id, costPrice: 25000, salePrice: 38000, minStock: 50 },
    { sku: "SKU-004", name: "Minyak Goreng 1L", categoryId: catFmcg.id, uomId: uomPcs.id, costPrice: 15000, salePrice: 18500, minStock: 60 },
    { sku: "SKU-005", name: "Hand Sanitizer 500ml", categoryId: catFarma.id, uomId: uomPcs.id, costPrice: 12000, salePrice: 19000, minStock: 40 },
  ];
  for (const p of products) {
    const prod = await prisma.product.upsert({ where: { sku: p.sku }, create: p, update: {} });
    await prisma.stockBalance.upsert({
      where: { productId_warehouseId: { productId: prod.id, warehouseId: whMain.id } },
      create: { productId: prod.id, warehouseId: whMain.id, qty: 150 },
      update: {},
    });
  }

  // Produk dengan kemasan BERJENJANG: Karton ⊃ Box ⊃ Botol ⊃ Satuan
  // base = SATUAN; 1 Botol=30 satuan, 1 Box=24 botol=720, 1 Karton=12 box=8640
  const sirup = await prisma.product.upsert({
    where: { sku: "SKU-006" },
    create: { sku: "SKU-006", name: "Sirup Vitamin Anak 100ml", categoryId: catFarma.id, uomId: uomSatuan.id, costPrice: 500, salePrice: 800, minStock: 1000 },
    update: { uomId: uomSatuan.id, costPrice: 500, salePrice: 800 },
  });
  for (const [uom, factor] of [[uomBotol, 30], [uomBox, 720], [uomKarton, 8640]] as const) {
    await prisma.productUom.upsert({
      where: { productId_uomId: { productId: sirup.id, uomId: uom.id } },
      create: { productId: sirup.id, uomId: uom.id, factorToBase: factor },
      update: { factorToBase: factor },
    });
  }
  await prisma.stockBalance.upsert({
    where: { productId_warehouseId: { productId: sirup.id, warehouseId: whMain.id } },
    create: { productId: sirup.id, warehouseId: whMain.id, qty: 8640 }, // 1 karton
    update: {},
  });

  // Company profile (PKP — Pengusaha Kena Pajak penerbit faktur)
  const existingCompany = await prisma.companyProfile.findFirst();
  if (!existingCompany) {
    await prisma.companyProfile.create({
      data: { name: "PT Distriversa Buanamas", npwp: "01.234.567.8-901.000", address: "Jl. Rawaterate 1 No. 6, Pulogadung, Jakarta Timur 13920" },
    });
  }

  // Customers + Vendors
  await prisma.customer.upsert({ where: { code: "CUST-001" }, create: { code: "CUST-001", name: "Toko Sumber Rejeki", phone: "0812345678", address: "Bekasi", npwp: "02.345.678.9-012.000", creditLimit: 50000000, channel: "MINIMARKET", branchId: branch.id }, update: { npwp: "02.345.678.9-012.000", channel: "MINIMARKET", branchId: branch.id } });
  await prisma.customer.upsert({ where: { code: "CUST-002" }, create: { code: "CUST-002", name: "Apotek Sehat Sentosa", phone: "0898765432", address: "Jakarta", npwp: "03.456.789.0-123.000", creditLimit: 30000000, channel: "APOTEK", branchId: branch.id }, update: { npwp: "03.456.789.0-123.000", channel: "APOTEK", branchId: branch.id } });

  // Contoh outlet per segmen (representasi dari 50.000 outlet) tersebar di cabang
  const OUTLETS = [
    { code: "OUT-SM01", name: "Supermarket Mega Bandung", channel: "SUPERMARKET", city: "Bandung", limit: 100000000 },
    { code: "OUT-MM01", name: "Minimarket Cepat Surabaya", channel: "MINIMARKET", city: "Surabaya", limit: 25000000 },
    { code: "OUT-PS01", name: "Kios Pasar Johar Semarang", channel: "PASAR", city: "Semarang", limit: 10000000 },
    { code: "OUT-AP01", name: "Apotek Kimia Medan", channel: "APOTEK", city: "Medan", limit: 40000000 },
    { code: "OUT-TO01", name: "Toko Obat Sehat Makassar", channel: "TOKO_OBAT", city: "Makassar", limit: 15000000 },
    { code: "OUT-SL01", name: "Salon Cantik Denpasar", channel: "SALON", city: "Denpasar", limit: 8000000 },
    { code: "OUT-RS01", name: "RS Harapan Bunda Palembang", channel: "RUMAH_SAKIT", city: "Palembang", limit: 200000000 },
    { code: "OUT-KL01", name: "Klinik Sehat Yogyakarta", channel: "KLINIK", city: "Yogyakarta", limit: 50000000 },
  ];
  for (const o of OUTLETS) {
    const br = await prisma.branch.findFirst({ where: { name: `Cabang ${o.city}` } });
    await prisma.customer.upsert({
      where: { code: o.code },
      create: { code: o.code, name: o.name, channel: o.channel, address: o.city, branchId: br?.id, creditLimit: o.limit },
      update: { channel: o.channel, branchId: br?.id },
    });
  }
  await prisma.vendor.upsert({ where: { code: "VEN-001" }, create: { code: "VEN-001", name: "PT Inti Pangan Sejahtera", phone: "0211234567", address: "Pulogadung", npwp: "04.567.890.1-234.000" }, update: { npwp: "04.567.890.1-234.000" } });
  await prisma.vendor.upsert({ where: { code: "VEN-002" }, create: { code: "VEN-002", name: "CV Mitra Pasokan", phone: "0227654321", address: "Bandung", npwp: "05.678.901.2-345.000" }, update: { npwp: "05.678.901.2-345.000" } });

  // Sample fixed assets (acquired earlier so depreciation has run-up periods)
  await prisma.fixedAsset.upsert({
    where: { code: "AST-001" },
    create: { code: "AST-001", name: "Truk Box Mitsubishi Canter", category: "Kendaraan", acquisitionDate: new Date("2025-01-15"), acquisitionCost: 360000000, salvageValue: 60000000, usefulLifeMonths: 60 },
    update: {},
  });
  await prisma.fixedAsset.upsert({
    where: { code: "AST-002" },
    create: { code: "AST-002", name: "Forklift Toyota 2.5T", category: "Alat Berat", acquisitionDate: new Date("2025-06-01"), acquisitionCost: 180000000, salvageValue: 30000000, usefulLifeMonths: 60 },
    update: {},
  });
  await prisma.fixedAsset.upsert({
    where: { code: "AST-003" },
    create: { code: "AST-003", name: "Server & Perangkat IT", category: "Elektronik", acquisitionDate: new Date("2026-01-10"), acquisitionCost: 90000000, salvageValue: 9000000, usefulLifeMonths: 36 },
    update: {},
  });

  // Sample CRM leads (pipeline)
  if ((await prisma.lead.count()) === 0) {
    await prisma.lead.createMany({
      data: [
        { name: "Pak Hendra", company: "Toko Berkah Jaya", phone: "0813111222", source: "Kanvasing", stage: "NEW", estimatedValue: 25000000, note: "Tertarik produk FMCG" },
        { name: "Bu Ratna", company: "Apotek Medika", phone: "0814333444", source: "Referral", stage: "QUALIFIED", estimatedValue: 40000000, note: "Minta penawaran farmasi" },
        { name: "Pak Joko", company: "Minimarket Sejahtera", phone: "0815555666", source: "Web", stage: "QUALIFIED", estimatedValue: 60000000 },
        { name: "Bu Lia", company: "Grosir Hemat", phone: "0816777888", source: "Pameran", stage: "LOST", estimatedValue: 15000000, note: "Pilih kompetitor" },
      ],
    });
  }

  // Sample salesmen + target bulan berjalan
  const sm1 = await prisma.salesman.upsert({
    where: { code: "SLS-001" },
    create: { code: "SLS-001", name: "Andi Wijaya", phone: "0821111000", area: "Jakarta Timur", commissionRate: 0.025 },
    update: {},
  });
  const sm2 = await prisma.salesman.upsert({
    where: { code: "SLS-002" },
    create: { code: "SLS-002", name: "Siti Nurhaliza", phone: "0822222000", area: "Bekasi", commissionRate: 0.02 },
    update: {},
  });
  for (const [sm, target] of [[sm1, 100000000], [sm2, 75000000]] as const) {
    await prisma.salesTarget.upsert({
      where: { salesmanId_period: { salesmanId: sm.id, period: "2026-06" } },
      create: { salesmanId: sm.id, period: "2026-06", targetAmount: target },
      update: {},
    });
  }
  // Akun login per-salesman (role salesman, ter-link ke entity Salesman)
  const salesmanPass = await bcrypt.hash("salesman123", 10);
  for (const [uname, sm, full] of [["andi", sm1, "Andi Wijaya"], ["siti", sm2, "Siti Nurhaliza"]] as const) {
    await prisma.user.upsert({
      where: { username: uname },
      create: { username: uname, fullName: full, passwordHash: salesmanPass, roleId: salesmanRole.id, branchId: branch.id, salesmanId: sm.id },
      update: { roleId: salesmanRole.id, salesmanId: sm.id },
    });
  }

  // Sample legal documents (EWS — variasi masa berlaku)
  if ((await prisma.legalDocument.count()) === 0) {
    await prisma.legalDocument.createMany({
      data: [
        { title: "Sertifikat Halal Gudang Utama", docType: "SERTIFIKAT", entity: "Gudang Pusat Jakarta", number: "HAL-2024-0098", issuer: "BPJPH", issuedDate: new Date("2024-07-03"), expiryDate: new Date("2026-07-03") },
        { title: "Kontrak Distribusi PT Sumber Pangan", docType: "KONTRAK_MITRA", entity: "PT Sumber Pangan", number: "KTR-2025-014", issuedDate: new Date("2025-07-20"), expiryDate: new Date("2026-07-20") },
        { title: "TDP Outlet Bekasi", docType: "LEGALITAS", entity: "Outlet Bekasi", number: "TDP-09.05.1.234", issuedDate: new Date("2021-05-01"), expiryDate: new Date("2026-05-01") },
        { title: "Izin Usaha (SIUP) Cabang Jakarta", docType: "IZIN_USAHA", entity: "Cabang Jakarta Timur", number: "SIUP-503/2024", issuer: "DPMPTSP", issuedDate: new Date("2024-09-10"), expiryDate: new Date("2026-09-10") },
        { title: "Nomor Induk Berusaha (NIB)", docType: "LEGALITAS", entity: "PT Distriversa Buanamas", number: "NIB-1234567890", issuedDate: new Date("2022-06-01"), expiryDate: new Date("2027-06-01") },
      ],
    });
  }

  // Portal Mitra: akun self-service untuk 1 pelanggan + 1 vendor
  const custForPortal = await prisma.customer.findUnique({ where: { code: "CUST-002" } }); // Apotek Sehat Sentosa
  const vendForPortal = await prisma.vendor.findUnique({ where: { code: "VEN-002" } }); // CV Mitra Pasokan
  const portalHash = await bcrypt.hash("portal123", 10);
  if (custForPortal) {
    await prisma.portalUser.upsert({
      where: { username: "apotek" },
      create: { username: "apotek", passwordHash: portalHash, partnerType: "CUSTOMER", customerId: custForPortal.id },
      update: {},
    });
  }
  if (vendForPortal) {
    await prisma.portalUser.upsert({
      where: { username: "mitra" },
      create: { username: "mitra", passwordHash: portalHash, partnerType: "VENDOR", vendorId: vendForPortal.id },
      update: {},
    });
  }

  console.log("Seed selesai.");
  console.log("  Admin: admin/admin123 · Staff: staff/staff123 · Salesman: andi/salesman123, siti/salesman123");
  console.log("  Portal Mitra: apotek/portal123 (pelanggan), mitra/portal123 (vendor)");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
