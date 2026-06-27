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

  return (
    <div className="flex h-screen overflow-hidden">
      <aside className="w-64 bg-slate-900 text-slate-300 flex flex-col shrink-0">
        <div className="px-5 py-4 border-b border-slate-700/60">
          <LogoCompact />
        </div>
        <nav className="flex-1 overflow-y-auto py-3">
          {groups.map((g, gi) => (
            <div key={gi} className="mb-1">
              {g.section && (
                <div className="px-5 pt-4 pb-1.5 text-[11px] uppercase tracking-wider text-slate-500 font-bold">{g.section}</div>
              )}
              {g.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3 mx-2 my-0.5 py-2 rounded-xl text-[15px] transition ${
                      isActive ? "bg-white/10 text-white font-semibold" : "hover:bg-white/5 hover:text-white"
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <span
                        className="w-9 h-9 rounded-lg flex items-center justify-center text-lg shrink-0 transition"
                        style={{ background: isActive ? item.color : item.color + "26", boxShadow: isActive ? `0 2px 8px ${item.color}66` : "none" }}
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
        <div className="px-4 py-3 border-t border-slate-700/60">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-9 h-9 rounded-full bg-slate-700 flex items-center justify-center text-white font-bold">
              {(user?.fullName ?? "U").charAt(0)}
            </div>
            <div className="min-w-0">
              <div className="text-white text-sm font-medium truncate">{user?.fullName}</div>
              <div className="text-slate-400 text-xs capitalize">{user?.role}</div>
            </div>
          </div>
          <button onClick={() => setConfirmLogout(true)} className="w-full flex items-center justify-center gap-2 py-2 rounded-lg bg-red-500/10 text-red-400 hover:bg-red-500/20 text-sm font-medium">🚪 Keluar</button>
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
        <header className="h-14 bg-white border-b border-slate-200 flex items-center justify-end gap-3 px-6 shrink-0">
          <Notifications />
          <div className="w-9 h-9 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold text-sm">
            {(user?.fullName ?? "U").charAt(0)}
          </div>
        </header>
        <div className="flex-1 overflow-y-auto">
          <div className="max-w-6xl mx-auto p-6">
            {allowed ? <Outlet /> : <Navigate to={fallback} replace />}
          </div>
        </div>
      </main>
    </div>
  );
}
