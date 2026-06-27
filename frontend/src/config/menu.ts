export interface NavItem {
  to: string;
  label: string;
  icon: string;
  perm?: string; // permission required (admin role bypasses); undefined = always visible
  end?: boolean;
}
export interface NavGroup {
  section?: string;
  items: NavItem[];
}

/**
 * Sidebar menu + access control. `perm` maps each page to a permission tier
 * (admin bypasses all). Used by Layout (render) and App (route guards).
 */
export const MENU: NavGroup[] = [
  {
    items: [{ to: "/", label: "Dashboard", icon: "📊", end: true, perm: "reports.read" }],
  },
  {
    section: "Master Data",
    items: [
      { to: "/products", label: "Produk", icon: "📦", perm: "master.read" },
      { to: "/customers", label: "Pelanggan", icon: "🧑‍💼", perm: "master.read" },
      { to: "/vendors", label: "Vendor", icon: "🏭", perm: "master.read" },
      { to: "/warehouses", label: "Gudang", icon: "🏬", perm: "master.read" },
      { to: "/categories", label: "Kategori", icon: "🏷️", perm: "master.read" },
      { to: "/uoms", label: "Satuan (UoM)", icon: "📏", perm: "master.read" },
      { to: "/uom-setup", label: "Satuan & Konversi", icon: "📐", perm: "master.read" },
    ],
  },
  {
    section: "Operasional",
    items: [
      { to: "/inventory", label: "Inventori", icon: "📋", perm: "inventory.read" },
      { to: "/wms", label: "WMS (Bin/Putaway)", icon: "🗄️", perm: "inventory.read" },
      { to: "/transfers", label: "Transfer Barang", icon: "🔁", perm: "inventory.read" },
      { to: "/sales", label: "Penjualan", icon: "🛒", perm: "sales.read" },
      { to: "/crm", label: "CRM & Loyalty", icon: "🤝", perm: "sales.read" },
      { to: "/sfa", label: "SFA & Salesman", icon: "🧑‍✈️", perm: "sales.read" },
      { to: "/purchasing", label: "Pembelian", icon: "🧾", perm: "purchasing.read" },
      { to: "/returns", label: "Retur (RMA)", icon: "↩️", perm: "sales.read" },
      { to: "/purchase-returns", label: "Retur ke Vendor", icon: "🔙", perm: "purchasing.read" },
      { to: "/logistics", label: "Logistik", icon: "🚚", perm: "sales.read" },
    ],
  },
  {
    section: "Keuangan",
    items: [
      { to: "/finance/accounts", label: "Akun (COA)", icon: "🏦", perm: "finance.read" },
      { to: "/finance/journals", label: "Jurnal & Buku Besar", icon: "📒", perm: "finance.read" },
      { to: "/finance/receivables", label: "Piutang & Hutang", icon: "💰", perm: "finance.read" },
      { to: "/finance/periods", label: "Buka / Tutup Buku", icon: "📕", perm: "finance.read" },
      { to: "/bi", label: "Laporan & BI", icon: "📈", perm: "reports.read" },
      { to: "/assets", label: "Manajemen Aset", icon: "🏢", perm: "finance.read" },
      { to: "/legal", label: "Legal & Kemitraan", icon: "📜", perm: "finance.read" },
      { to: "/tax", label: "Pajak (e-Faktur)", icon: "🧮", perm: "finance.read" },
      { to: "/risk", label: "Manajemen Risiko", icon: "⚖️", perm: "finance.read" },
    ],
  },
  {
    section: "Sistem",
    items: [{ to: "/audit", label: "Audit Log", icon: "🔒", perm: "admin.audit.read" }],
  },
];

/** Flat map of route path → required permission (for route guards). */
export const ROUTE_PERM: Record<string, string | undefined> = Object.fromEntries(
  MENU.flatMap((g) => g.items).map((i) => [i.to, i.perm]),
);

/** All nav items in order (for computing the first page a user can access). */
export const ALL_ITEMS: NavItem[] = MENU.flatMap((g) => g.items);
