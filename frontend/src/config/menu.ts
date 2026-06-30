export interface NavItem {
  to: string;
  label: string;
  short?: string; // label pendek untuk tile launcher
  icon: string;
  color: string; // warna khas modul (hex) — bantu daya ingat berbasis warna+ikon
  perm?: string; // permission required (admin role bypasses); undefined = always visible
  end?: boolean;
}
export interface NavGroup {
  section?: string;
  items: NavItem[];
}

/**
 * Menu + akses + identitas visual (ikon & warna) tiap modul.
 * Dipakai Layout (sidebar), Beranda (launcher ikon), dan App (route guard).
 */
export const MENU: NavGroup[] = [
  {
    items: [{ to: "/", label: "Beranda", icon: "🏠", color: "#2563eb", end: true, perm: "reports.read" }],
  },
  {
    section: "Data Master",
    items: [
      { to: "/products", label: "Produk", icon: "📦", color: "#d97706", perm: "master.read" },
      { to: "/price-list", label: "Daftar Harga", short: "Harga", icon: "🏷️", color: "#0d9488", perm: "master.read" },
      { to: "/promos", label: "Promo Bonus", short: "Promo", icon: "🎁", color: "#db2777", perm: "master.read" },
      { to: "/customers", label: "Pelanggan", icon: "🧑‍💼", color: "#7c3aed", perm: "master.read" },
      { to: "/vendors", label: "Vendor", icon: "🏭", color: "#e11d48", perm: "master.read" },
      { to: "/principals", label: "Prinsipal", short: "Prinsipal", icon: "🏷️", color: "#2563eb", perm: "master.read" },
      { to: "/warehouses", label: "Gudang", icon: "🏬", color: "#0d9488", perm: "master.read" },
      { to: "/categories", label: "Kategori", icon: "🏷️", color: "#ea580c", perm: "master.read" },
      { to: "/uoms", label: "Satuan (UoM)", short: "Satuan", icon: "📏", color: "#0891b2", perm: "master.read" },
      { to: "/uom-setup", label: "Satuan & Konversi", short: "Konversi", icon: "📐", color: "#06b6d4", perm: "master.read" },
    ],
  },
  {
    section: "Operasional",
    items: [
      { to: "/inventory", label: "Inventori", icon: "📋", color: "#059669", perm: "inventory.read" },
      { to: "/wms", label: "WMS (Bin/Putaway)", short: "WMS Bin", icon: "🗄️", color: "#4f46e5", perm: "modules.advanced" },
      { to: "/transfers", label: "Transfer Barang", short: "Transfer", icon: "🔁", color: "#0ea5e9", perm: "inventory.read" },
      { to: "/quotations", label: "Penawaran", short: "Penawaran", icon: "📝", color: "#0891b2", perm: "modules.advanced" },
      { to: "/sales", label: "Penjualan", icon: "🛒", color: "#2563eb", perm: "sales.read" },
      { to: "/crm", label: "CRM & Loyalty", short: "CRM", icon: "🤝", color: "#db2777", perm: "modules.advanced" },
      { to: "/sfa", label: "SFA & Salesman", short: "Salesman", icon: "🧑‍✈️", color: "#9333ea", perm: "sales.read" },
      { to: "/journey", label: "Rencana Kunjungan", short: "Rute", icon: "🗺️", color: "#0891b2", perm: "sales.read" },
      { to: "/journey-weekly", label: "Jadwal Mingguan", short: "Jadwal", icon: "🗓️", color: "#0d9488", perm: "sfa.plan.write" },
      { to: "/sfa-kpi", label: "KPI SFA", short: "KPI", icon: "📊", color: "#9333ea", perm: "sales.read" },
      { to: "/outlet-targets", label: "Target Stok Outlet", short: "Target", icon: "🎯", color: "#0891b2", perm: "sfa.plan.write" },
      { to: "/reorder", label: "Reorder & PR", short: "Reorder", icon: "📉", color: "#16a34a", perm: "purchasing.read" },
      { to: "/purchasing", label: "Pembelian", icon: "🧾", color: "#0f766e", perm: "purchasing.read" },
      { to: "/returns", label: "Retur Penjualan", short: "Retur", icon: "↩️", color: "#f59e0b", perm: "sales.read" },
      { to: "/purchase-returns", label: "Retur ke Vendor", short: "Retur Beli", icon: "🔙", color: "#dc2626", perm: "purchasing.read" },
      { to: "/principal-claims", label: "Klaim & Rebate Prinsipal", short: "Klaim", icon: "📑", color: "#7c3aed", perm: "finance.read" },
      { to: "/logistics", label: "Logistik", icon: "🚚", color: "#d97706", perm: "sales.read" },
    ],
  },
  {
    section: "Keuangan",
    items: [
      { to: "/finance/accounts", label: "Akun (COA)", short: "Akun", icon: "🏦", color: "#475569", perm: "finance.read" },
      { to: "/finance/journals", label: "Jurnal & Buku Besar", short: "Jurnal", icon: "📒", color: "#ca8a04", perm: "finance.read" },
      { to: "/finance/receivables", label: "Piutang & Hutang", short: "Piutang", icon: "💰", color: "#16a34a", perm: "finance.read" },
      { to: "/cash-recon", label: "Rekap Setoran Kas", short: "Setoran", icon: "🧾", color: "#16a34a", perm: "reports.read" },
      { to: "/finance/statements", label: "Laporan Keuangan", short: "Neraca/L-R", icon: "⚖️", color: "#0f766e", perm: "finance.read" },
      { to: "/finance/corrections", label: "Koreksi Jurnal", short: "Koreksi", icon: "✏️", color: "#dc2626", perm: "finance.read" },
      { to: "/finance/periods", label: "Tutup Buku", icon: "📕", color: "#b91c1c", perm: "finance.read" },
      { to: "/bi", label: "Laporan & BI", short: "Laporan", icon: "📈", color: "#4f46e5", perm: "reports.read" },
      { to: "/assets", label: "Aset Tetap", icon: "🏢", color: "#1d4ed8", perm: "finance.read" },
      { to: "/legal", label: "Legal & Izin", icon: "📜", color: "#92400e", perm: "modules.advanced" },
      { to: "/tax", label: "Pajak (e-Faktur)", short: "Pajak", icon: "🧮", color: "#be123c", perm: "finance.read" },
      { to: "/risk", label: "Manajemen Risiko", short: "Risiko", icon: "⚖️", color: "#c2410c", perm: "modules.advanced" },
    ],
  },
  {
    section: "Sistem",
    items: [
      { to: "/users", label: "Manajemen Pengguna", short: "Pengguna", icon: "👤", color: "#7c3aed", perm: "admin.users.read" },
      { to: "/settings", label: "Pengaturan", short: "Setelan", icon: "⚙️", color: "#0f766e", perm: "admin.settings.write" },
      { to: "/audit", label: "Audit Log", short: "Audit", icon: "🔒", color: "#64748b", perm: "admin.audit.read" },
    ],
  },
];

/** Flat map of route path → required permission (for route guards). */
export const ROUTE_PERM: Record<string, string | undefined> = Object.fromEntries(
  MENU.flatMap((g) => g.items).map((i) => [i.to, i.perm]),
);

/** All nav items in order (for computing the first page a user can access). */
export const ALL_ITEMS: NavItem[] = MENU.flatMap((g) => g.items);
