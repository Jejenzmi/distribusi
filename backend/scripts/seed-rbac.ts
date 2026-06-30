// Seed RBAC saja (idempoten): permissions, roles berjenjang, grant, user manager.
// Aman dijalankan kapan saja (tidak menyentuh data transaksi).
// Jalankan: npx tsx scripts/seed-rbac.ts
import bcrypt from "bcryptjs";
import { prisma } from "../src/lib/prisma.js";

const PERMISSIONS = [
  "master.read", "master.write",
  "inventory.read", "inventory.write",
  "sales.read", "sales.write",
  "purchasing.read", "purchasing.write",
  "finance.read", "finance.write",
  "reports.read",
  "finance.correction.approve", "purchasing.requisition.approve",
  "sfa.plan.write", // SPV menyusun rencana kunjungan
  "sales.price.override", // boleh override harga di luar price-list (manajer/admin)
  "modules.advanced", // modul lanjutan (WMS bin, Penawaran, CRM, Legal, Risk) — admin saja (bypass)
  "admin.users.read", "admin.users.write", "admin.audit.read",
];

async function main() {
  for (const code of PERMISSIONS) await prisma.permission.upsert({ where: { code }, create: { code }, update: {} });
  const allPerms = await prisma.permission.findMany();

  const role = async (name: string, description: string) =>
    prisma.role.upsert({ where: { name }, create: { name, description }, update: { description } });
  const admin = await role("admin", "Administrator (full access)");
  const manager = await role("manager", "Manajer/Atasan (persetujuan koreksi & PR)");
  const staff = await role("staff", "Operasional");
  const salesman = await role("salesman", "Sales lapangan");
  const driver = await role("driver", "Driver/Sopir pengiriman (logistik lapangan)");
  const spv = await role("spv", "Supervisor/Team Leader sales (menyusun rute kunjungan)");

  const staffCodes = new Set(["master.read", "inventory.read", "inventory.write", "sales.read", "sales.write", "purchasing.read", "purchasing.write", "finance.read", "reports.read"]);
  const managerCodes = new Set([...staffCodes, "master.write", "finance.write", "finance.correction.approve", "purchasing.requisition.approve", "sfa.plan.write", "sales.price.override"]);
  const salesmanCodes = new Set(["master.read", "sales.read", "sales.write"]);
  const driverCodes = new Set(["master.read", "sales.read"]); // lihat order/surat jalan; aksi logistik tak ber-perm khusus
  const spvCodes = new Set(["master.read", "sales.read", "sales.write", "reports.read", "sfa.plan.write"]); // susun & pantau rute kunjungan
  const grant = async (roleId: string, codes: Set<string> | "all") => {
    for (const p of allPerms) {
      if (codes !== "all" && !codes.has(p.code)) continue;
      await prisma.rolePermission.upsert({ where: { roleId_permissionId: { roleId, permissionId: p.id } }, create: { roleId, permissionId: p.id }, update: {} });
    }
  };
  await grant(admin.id, "all");
  await grant(manager.id, managerCodes);
  await grant(staff.id, staffCodes);
  await grant(salesman.id, salesmanCodes);
  await grant(driver.id, driverCodes);
  await grant(spv.id, spvCodes);

  const branch = await prisma.branch.findFirst();
  await prisma.user.upsert({
    where: { username: "manager" },
    create: { username: "manager", fullName: "Manajer Operasional", email: "manager@erp.local", passwordHash: await bcrypt.hash("manager123", 10), roleId: manager.id, branchId: branch?.id },
    update: { roleId: manager.id },
  });
  await prisma.user.upsert({
    where: { username: "driver" },
    create: { username: "driver", fullName: "Driver Pengiriman", email: "driver@erp.local", position: "Sopir", passwordHash: await bcrypt.hash("driver123", 10), roleId: driver.id, branchId: branch?.id },
    update: { roleId: driver.id },
  });
  await prisma.user.upsert({
    where: { username: "spv" },
    create: { username: "spv", fullName: "Supervisor Sales", email: "spv@erp.local", position: "Team Leader", passwordHash: await bcrypt.hash("spv123", 10), roleId: spv.id, branchId: branch?.id },
    update: { roleId: spv.id },
  });
  // Assign semua salesman tanpa supervisor ke user spv ini (default)
  const spvUser = await prisma.user.findUnique({ where: { username: "spv" } });
  if (spvUser) await prisma.salesman.updateMany({ where: { supervisorId: null }, data: { supervisorId: spvUser.id } });
  console.log("RBAC OK → roles: admin, manager, staff, salesman, driver, spv. User spv/spv123 siap.");
  await prisma.$disconnect();
}
main();
