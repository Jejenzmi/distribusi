import { useState } from "react";
import { NavLink, Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../store/auth";
import { MENU, ROUTE_PERM, ALL_ITEMS } from "../config/menu";
import { ConfirmDialog } from "./ui";
import { LogoCompact } from "./Logo";
import { Notifications } from "./Notifications";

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
  const current = ALL_ITEMS.find((i) => i.to === pathname);

  return (
    <div className="flex h-screen overflow-hidden">
      <aside className="w-64 flex flex-col shrink-0 text-slate-300" style={{ background: "linear-gradient(180deg,#101d36,#0a1322)" }}>
        <div className="px-5 py-4 border-b border-white/10">
          <LogoCompact />
        </div>
        <nav className="flex-1 overflow-y-auto py-3">
          {groups.map((g, gi) => (
            <div key={gi} className="mb-1">
              {g.section && (
                <div className="px-5 pt-4 pb-1.5 text-[11px] uppercase tracking-widest text-slate-500 font-bold">{g.section}</div>
              )}
              {g.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `group relative flex items-center gap-3 px-3 mx-2 my-0.5 py-2 rounded-xl text-[15px] transition-all ${
                      isActive ? "text-white font-semibold" : "hover:bg-white/5 hover:text-white"
                    }`
                  }
                  style={({ isActive }: any) => (isActive ? { background: item.color + "1f" } : {})}
                >
                  {({ isActive }) => (
                    <>
                      {isActive && <span className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r-full" style={{ background: item.color }} />}
                      <span
                        className="w-9 h-9 rounded-xl flex items-center justify-center text-lg shrink-0 transition-transform group-hover:scale-105"
                        style={{ background: isActive ? item.color : item.color + "26", boxShadow: isActive ? `0 4px 12px ${item.color}66` : "none" }}
                      >
                        {item.icon}
                      </span>
                      <span className="truncate">{item.label}</span>
                    </>
                  )}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="px-4 py-3 border-t border-white/10">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-9 h-9 rounded-full flex items-center justify-center text-white font-bold" style={{ background: "linear-gradient(135deg,#0e9488,#2563eb)" }}>
              {(user?.fullName ?? "U").charAt(0)}
            </div>
            <div className="min-w-0">
              <div className="text-white text-sm font-medium truncate">{user?.fullName}</div>
              <div className="text-slate-400 text-xs capitalize">{user?.role}</div>
            </div>
          </div>
          <button onClick={() => setConfirmLogout(true)} className="w-full flex items-center justify-center gap-2 py-2 rounded-xl bg-red-500/10 text-red-300 hover:bg-red-500/20 text-sm font-semibold transition">🚪 Keluar</button>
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

      <main className="flex-1 flex flex-col overflow-hidden">
        <header className="h-16 bg-white/80 backdrop-blur border-b border-slate-200/70 flex items-center justify-between gap-3 px-6 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            {current && (
              <span className="w-9 h-9 rounded-xl flex items-center justify-center text-lg shrink-0" style={{ background: current.color + "1a", color: current.color }}>{current.icon}</span>
            )}
            <div className="font-bold text-slate-700 truncate">{current?.label ?? "ERP Distribusi"}</div>
          </div>
          <div className="flex items-center gap-3">
            <Notifications />
            <div className="w-9 h-9 rounded-full text-white flex items-center justify-center font-bold text-sm" style={{ background: "linear-gradient(135deg,#0e9488,#2563eb)" }}>
              {(user?.fullName ?? "U").charAt(0)}
            </div>
          </div>
        </header>
        <div className="flex-1 overflow-y-auto">
          <div className="max-w-6xl mx-auto p-6">
            <div key={pathname} className="page-fade">
              {allowed ? <Outlet /> : <Navigate to={fallback} replace />}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
