import { useState } from "react";
import { NavLink, Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../store/auth";
import { MENU, ROUTE_PERM, ALL_ITEMS } from "../config/menu";
import { ConfirmDialog } from "./ui";

export default function Layout() {
  const { user, logout, can } = useAuth();
  const nav = useNavigate();
  const { pathname } = useLocation();
  const [confirmLogout, setConfirmLogout] = useState(false);

  // Filter each group by permission; drop groups with no visible items.
  const groups = MENU.map((g) => ({
    section: g.section,
    items: g.items.filter((i) => !i.perm || can(i.perm)),
  })).filter((g) => g.items.length > 0);

  // Route guard: block direct access to pages the role can't see.
  const perm = ROUTE_PERM[pathname];
  const allowed = perm === undefined || can(perm);
  const fallback = ALL_ITEMS.find((i) => !i.perm || can(i.perm))?.to ?? "/login";

  return (
    <div className="flex h-screen overflow-hidden">
      <aside className="w-60 bg-slate-900 text-slate-300 flex flex-col shrink-0">
        <div className="px-5 py-4 border-b border-slate-700/60">
          <div className="text-white font-bold text-lg leading-tight">ERP Distribusi</div>
          <div className="text-xs text-slate-400">PT Distriversa Buanamas</div>
        </div>
        <nav className="flex-1 overflow-y-auto py-3">
          {groups.map((g, gi) => (
            <div key={gi}>
              {g.section && (
                <div className="px-5 pt-4 pb-1 text-[10px] uppercase tracking-wider text-slate-500 font-semibold">{g.section}</div>
              )}
              {g.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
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
              ))}
            </div>
          ))}
        </nav>
        <div className="px-5 py-3 border-t border-slate-700/60 text-xs">
          <div className="text-white font-medium">{user?.fullName}</div>
          <div className="text-slate-400 capitalize mb-2">{user?.role}</div>
          <button onClick={() => setConfirmLogout(true)} className="text-red-400 hover:text-red-300">Keluar →</button>
        </div>
      </aside>

      <ConfirmDialog
        open={confirmLogout}
        icon="🚪"
        variant="danger"
        title="Keluar dari aplikasi?"
        message={<>Anda akan keluar sebagai <b>{user?.fullName}</b>. Pastikan pekerjaan sudah tersimpan.</>}
        confirmLabel="Ya, Keluar"
        onConfirm={() => { setConfirmLogout(false); logout(); nav("/login"); }}
        onClose={() => setConfirmLogout(false)}
      />

      <main className="flex-1 overflow-y-auto">
        <div className="max-w-6xl mx-auto p-6">
          {allowed ? <Outlet /> : <Navigate to={fallback} replace />}
        </div>
      </main>
    </div>
  );
}
