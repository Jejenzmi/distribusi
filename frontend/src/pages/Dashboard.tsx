import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { api, unwrap } from "../lib/api";
import { useAuth } from "../store/auth";
import { Card, Empty, Badge, fmtIDR } from "../components/ui";
import { MENU } from "../config/menu";

interface DashboardData {
  counts: { products: number; customers: number; vendors: number; salesOrders: number; purchaseOrders: number };
  finance: { arOutstanding: number; apOutstanding: number; salesTotal: number };
  lowStock: { product: string; warehouse: string; qty: number; minStock: number }[];
  recentSalesOrders: { id: string; number: string; customer: string; total: number; status: string }[];
}
interface LegalDoc { id: string; title: string; entity: string; daysToExpiry: number }

function KpiCard({ icon, label, value, color }: { icon: string; label: string; value: string; color: string }) {
  return (
    <Card className="p-4 flex items-center gap-3">
      <div className="w-12 h-12 rounded-2xl flex items-center justify-center text-2xl shrink-0" style={{ background: color + "1a", color }}>{icon}</div>
      <div className="min-w-0">
        <div className="text-sm text-slate-500">{label}</div>
        <div className="text-xl font-bold leading-tight" style={{ color }}>{value}</div>
      </div>
    </Card>
  );
}

export default function Dashboard() {
  const nav = useNavigate();
  const { user, can } = useAuth();
  const { data } = useQuery({ queryKey: ["dashboard"], queryFn: () => unwrap<DashboardData>(api.get("/reports/dashboard")) });
  const legal = useQuery({ queryKey: ["legal-ews-dash"], queryFn: () => unwrap<LegalDoc[]>(api.get("/legal/ews")) });

  // Menu launcher: semua modul yang boleh diakses (kecuali Beranda sendiri).
  const groups = MENU
    .map((g) => ({ section: g.section, items: g.items.filter((i) => i.to !== "/" && (!i.perm || can(i.perm))) }))
    .filter((g) => g.items.length > 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-800">Halo, {user?.fullName?.split(" ")[0]} 👋</h1>
        <p className="text-slate-500">Selamat datang di ERP Distribusi. Pilih menu dengan mengetuk ikon di bawah.</p>
      </div>

      {data && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard icon="💵" label="Total Penjualan" value={fmtIDR(data.finance.salesTotal)} color="#2563eb" />
          <KpiCard icon="💰" label="Piutang (AR)" value={fmtIDR(data.finance.arOutstanding)} color="#d97706" />
          <KpiCard icon="🧾" label="Hutang (AP)" value={fmtIDR(data.finance.apOutstanding)} color="#dc2626" />
          <KpiCard icon="📦" label="Jumlah Produk" value={String(data.counts.products)} color="#059669" />
        </div>
      )}

      {/* Launcher ikon — navigasi berbasis gambar */}
      <Card className="p-5">
        <h2 className="text-lg font-bold text-slate-800 mb-1">Menu Utama</h2>
        <p className="text-sm text-slate-400 mb-4">Ketuk ikon untuk membuka modul</p>
        <div className="space-y-5">
          {groups.map((g, gi) => (
            <div key={gi}>
              {g.section && <div className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">{g.section}</div>}
              <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-2">
                {g.items.map((item) => (
                  <button
                    key={item.to}
                    onClick={() => nav(item.to)}
                    className="flex flex-col items-center gap-2 p-3 rounded-2xl hover:bg-slate-50 active:scale-95 transition group"
                  >
                    <div
                      className="w-16 h-16 rounded-2xl flex items-center justify-center text-3xl shadow-sm group-hover:scale-105 group-hover:shadow-md transition"
                      style={{ background: item.color + "1a", color: item.color }}
                    >
                      {item.icon}
                    </div>
                    <span className="text-[13px] font-semibold text-slate-700 text-center leading-tight">{item.short ?? item.label}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid lg:grid-cols-2 gap-5">
        <Card className="p-5">
          <h3 className="font-bold text-slate-800 mb-3 flex items-center gap-2"><span className="text-xl">🛒</span> Penjualan Terbaru</h3>
          {!data?.recentSalesOrders.length ? <Empty /> : (
            <div className="space-y-2">
              {data.recentSalesOrders.map((so) => (
                <div key={so.id} className="flex items-center justify-between text-sm py-1.5 border-b border-slate-50 last:border-0">
                  <div><span className="font-medium text-slate-700">{so.number}</span><span className="text-slate-400 ml-2">{so.customer}</span></div>
                  <div className="flex items-center gap-3"><span className="text-slate-600">{fmtIDR(so.total)}</span><Badge value={so.status} /></div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-5">
          <h3 className="font-bold text-slate-800 mb-3 flex items-center gap-2"><span className="text-xl">⚠️</span> Stok Menipis</h3>
          {!data?.lowStock.length ? <Empty msg="Semua stok aman 👍" /> : (
            <div className="space-y-2">
              {data.lowStock.map((s, i) => (
                <div key={i} className="flex items-center justify-between text-sm py-1.5 border-b border-slate-50 last:border-0">
                  <div><span className="font-medium text-slate-700">{s.product}</span><span className="text-slate-400 ml-2">{s.warehouse}</span></div>
                  <span className="text-red-600 font-medium">{s.qty} / min {s.minStock}</span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Card className="p-5">
        <h3 className="font-bold text-slate-800 mb-3 flex items-center gap-2"><span className="text-xl">📜</span> Dokumen Legal Mendekati Kadaluarsa</h3>
        {!legal.data?.length ? <Empty msg="Tidak ada dokumen yang perlu perhatian" /> : (
          <div className="space-y-2">
            {legal.data.slice(0, 6).map((d) => (
              <div key={d.id} className="flex items-center justify-between text-sm py-1.5 border-b border-slate-50 last:border-0">
                <div><span className="font-medium text-slate-700">{d.title}</span><span className="text-slate-400 ml-2">{d.entity}</span></div>
                <span className={`font-semibold ${d.daysToExpiry < 0 ? "text-red-700" : d.daysToExpiry <= 30 ? "text-amber-600" : "text-blue-600"}`}>
                  {d.daysToExpiry < 0 ? `lewat ${-d.daysToExpiry} hari` : `${d.daysToExpiry} hari lagi`}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
