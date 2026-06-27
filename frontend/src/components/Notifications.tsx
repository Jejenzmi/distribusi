import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../store/auth";

interface Notif { id: string; type: string; title: string; message: string; link?: string; read: boolean; createdAt: string }

const TYPE_ICON: Record<string, string> = { SALES: "🛒", PURCHASE: "🧾", SHIPMENT: "🚚", TRANSFER: "🔁", FINANCE: "💰", STOCK: "📦" };

function timeAgo(iso: string) {
  const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "baru saja";
  if (s < 3600) return `${Math.floor(s / 60)} mnt lalu`;
  if (s < 86400) return `${Math.floor(s / 3600)} jam lalu`;
  return `${Math.floor(s / 86400)} hr lalu`;
}

/** "Ding" pendek via Web Audio (tanpa file asset). */
function playDing() {
  try {
    const Ctx = window.AudioContext || (window as any).webkitAudioContext;
    const ctx = new Ctx();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.connect(g);
    g.connect(ctx.destination);
    o.type = "sine";
    o.frequency.setValueAtTime(880, ctx.currentTime);
    o.frequency.setValueAtTime(1320, ctx.currentTime + 0.12);
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.4);
    o.start();
    o.stop(ctx.currentTime + 0.4);
    o.onended = () => ctx.close();
  } catch {
    /* ignore */
  }
}

function showDesktop(title: string, body: string) {
  try {
    if ("Notification" in window && Notification.permission === "granted") {
      new Notification(title, { body, icon: "/vite.svg", tag: "erp" });
    }
  } catch {
    /* ignore */
  }
}

export function Notifications() {
  const token = useAuth((s) => s.accessToken);
  const nav = useNavigate();
  const [items, setItems] = useState<Notif[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [toasts, setToasts] = useState<Notif[]>([]);
  const esRef = useRef<EventSource | null>(null);

  // initial load + minta izin desktop notification
  useEffect(() => {
    api.get("/notifications").then((r) => { setItems(r.data.data.items); setUnread(r.data.data.unread); }).catch(() => {});
    if ("Notification" in window && Notification.permission === "default") {
      Notification.requestPermission().catch(() => {});
    }
  }, []);

  // realtime via SSE
  useEffect(() => {
    if (!token) return;
    const es = new EventSource(`/api/notifications/stream?token=${encodeURIComponent(token)}`);
    esRef.current = es;
    es.addEventListener("notify", (e) => {
      const n: Notif = JSON.parse((e as MessageEvent).data);
      setItems((p) => [n, ...p].slice(0, 30));
      setUnread((u) => u + 1);
      setToasts((p) => [n, ...p]);
      setTimeout(() => setToasts((p) => p.filter((x) => x.id !== n.id)), 6000);
      playDing();
      showDesktop(n.title, n.message);
    });
    es.onerror = () => {}; // EventSource auto-reconnects
    return () => es.close();
  }, [token]);

  async function openPanel() {
    setOpen((o) => !o);
    if (!open && unread > 0) {
      setUnread(0);
      setItems((p) => p.map((i) => ({ ...i, read: true })));
      api.post("/notifications/read-all").catch(() => {});
    }
  }

  function go(n: Notif) {
    setOpen(false);
    if (n.link) nav(n.link);
  }

  return (
    <>
      <div className="relative">
        <button onClick={openPanel} className="relative w-10 h-10 rounded-full hover:bg-slate-100 flex items-center justify-center text-xl transition" title="Notifikasi">
          🔔
          {unread > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center animate-pulse">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </button>

        {open && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
            <div className="absolute right-0 mt-2 w-80 max-h-[28rem] overflow-y-auto bg-white rounded-2xl shadow-2xl border border-slate-200 z-50">
              <div className="px-4 py-3 border-b border-slate-100 font-bold text-slate-700 flex items-center justify-between">
                <span>Notifikasi</span><span className="text-xs font-normal text-slate-400">{items.length}</span>
              </div>
              {items.length === 0 ? (
                <div className="p-8 text-center text-slate-400 text-sm">Belum ada notifikasi</div>
              ) : (
                items.map((n) => (
                  <button key={n.id} onClick={() => go(n)} className="w-full text-left px-4 py-3 hover:bg-slate-50 border-b border-slate-50 last:border-0 flex gap-3">
                    <span className="text-lg shrink-0">{TYPE_ICON[n.type] ?? "🔔"}</span>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-700">{n.title}</div>
                      <div className="text-xs text-slate-500 truncate">{n.message}</div>
                      <div className="text-[10px] text-slate-400 mt-0.5">{timeAgo(n.createdAt)}</div>
                    </div>
                  </button>
                ))
              )}
            </div>
          </>
        )}
      </div>

      {/* Toasts realtime (kanan atas) */}
      <div className="fixed top-4 right-4 z-[70] space-y-2 w-80">
        {toasts.map((t) => (
          <div key={t.id} onClick={() => go(t)} className="cursor-pointer bg-white rounded-xl shadow-2xl border-l-4 border-teal-500 p-3 flex gap-3 toast-in">
            <span className="text-xl shrink-0">{TYPE_ICON[t.type] ?? "🔔"}</span>
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-800">{t.title}</div>
              <div className="text-xs text-slate-500">{t.message}</div>
            </div>
          </div>
        ))}
      </div>
      <style>{`.toast-in{animation:toastin .35s cubic-bezier(.16,1,.3,1)}@keyframes toastin{from{opacity:0;transform:translateX(40px)}to{opacity:1;transform:none}}`}</style>
    </>
  );
}
