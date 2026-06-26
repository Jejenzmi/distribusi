import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "../store/auth";

const NAV = [
  { to: "/", label: "Dashboard", icon: "📊", end: true },
  { section: "Master Data" },
  { to: "/products", label: "Produk", icon: "📦" },
  { to: "/customers", label: "Pelanggan", icon: "🧑‍💼" },
  { to: "/vendors", label: "Vendor", icon: "🏭" },
  { to: "/warehouses", label: "Gudang", icon: "🏬" },
  { section: "Operasional" },
  { to: "/inventory", label: "Inventori", icon: "📋" },
  { to: "/sales", label: "Penjualan", icon: "🛒" },
  { to: "/crm", label: "CRM & Loyalty", icon: "🤝" },
  { to: "/sfa", label: "SFA & Salesman", icon: "🧑‍✈️" },
  { to: "/purchasing", label: "Pembelian", icon: "🧾" },
  { to: "/returns", label: "Retur (RMA)", icon: "↩️" },
  { to: "/logistics", label: "Logistik", icon: "🚚" },
  { section: "Keuangan" },
  { to: "/finance/accounts", label: "Akun (COA)", icon: "🏦" },
  { to: "/finance/journals", label: "Jurnal & Buku Besar", icon: "📒" },
  { to: "/finance/receivables", label: "Piutang & Hutang", icon: "💰" },
  { to: "/assets", label: "Manajemen Aset", icon: "🏢" },
  { to: "/legal", label: "Legal & Kemitraan", icon: "📜" },
  { to: "/tax", label: "Pajak (e-Faktur)", icon: "🧮" },
  { to: "/risk", label: "Manajemen Risiko", icon: "⚖️" },
  { section: "Sistem" },
  { to: "/audit", label: "Audit Log", icon: "🔒" },
];

export default function Layout() {
  const { user, logout } = useAuth();
  const nav = useNavigate();

  return (
    <div className="flex h-screen overflow-hidden">
      <aside className="w-60 bg-slate-900 text-slate-300 flex flex-col shrink-0">
        <div className="px-5 py-4 border-b border-slate-700/60">
          <div className="text-white font-bold text-lg leading-tight">ERP Distribusi</div>
          <div className="text-xs text-slate-400">PT Distriversa Buanamas</div>
        </div>
        <nav className="flex-1 overflow-y-auto py-3">
          {NAV.map((item, i) =>
            "section" in item ? (
              <div key={i} className="px-5 pt-4 pb-1 text-[10px] uppercase tracking-wider text-slate-500 font-semibold">{item.section}</div>
            ) : (
              <NavLink
                key={item.to}
                to={item.to!}
                end={item.end}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-5 py-2 text-sm transition ${
                    isActive ? "bg-blue-600 text-white" : "hover:bg-slate-800 hover:text-white"
                  }`
                }
              >
                <span className="w-5 text-center">{item.icon}</span>
                {item.label}
              </NavLink>
            ),
          )}
        </nav>
        <div className="px-5 py-3 border-t border-slate-700/60 text-xs">
          <div className="text-white font-medium">{user?.fullName}</div>
          <div className="text-slate-400 capitalize mb-2">{user?.role}</div>
          <button onClick={() => { logout(); nav("/login"); }} className="text-red-400 hover:text-red-300">Keluar →</button>
        </div>
      </aside>

      <main className="flex-1 overflow-y-auto">
        <div className="max-w-6xl mx-auto p-6">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
