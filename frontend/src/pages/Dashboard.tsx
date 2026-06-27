import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { api, unwrap } from "../lib/api";
import { useAuth } from "../store/auth";
import { Card, Empty, Badge, fmtIDR } from "../components/ui";

interface DashboardData {
  counts: { products: number; customers: number; vendors: number; salesOrders: number; purchaseOrders: number };
  finance: { arOutstanding: number; apOutstanding: number; salesTotal: number };
  lowStock: { product: string; warehouse: string; qty: number; minStock: number }[];
  recentSalesOrders: { id: string; number: string; customer: string; total: number; status: string }[];
}
interface Analytics {
  kpi: { revenue: number; arOutstanding: number; apOutstanding: number; inventoryValue: number; turnover: number; customers: number };
  salesTrend: { month: string; revenue: number; invoices: number }[];
  topProducts: { name: string; sku: string; qty: number; value: number }[];
  salesByChannel: { channel: string; value: number }[];
  aging: { current: number; d1_30: number; d31_60: number; over60: number };
}
interface LegalDoc { id: string; title: string; entity: string; daysToExpiry: number }

const CHANNEL: Record<string, string> = { SUPERMARKET: "Supermarket", MINIMARKET: "Minimarket", PASAR: "Pasar", APOTEK: "Apotek", TOKO_OBAT: "Toko Obat", SALON: "Salon", RUMAH_SAKIT: "RS", KLINIK: "Klinik", LAINNYA: "Lainnya" };

// ───────── View card (clickable) ─────────
function ViewCard({ icon, label, value, sub, color, onClick }: { icon: string; label: string; value: string; sub?: string; color: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="text-left rounded-2xl p-4 transition hover:shadow-lg hover:-translate-y-0.5 active:scale-[.98] text-white relative overflow-hidden"
      style={{ background: `linear-gradient(135deg, ${color}, ${color}cc)` }}>
      <div className="absolute -right-3 -top-3 text-6xl opacity-20">{icon}</div>
      <div className="text-sm/relaxed opacity-90">{label}</div>
      <div className="text-2xl font-extrabold mt-1 leading-tight">{value}</div>
      <div className="text-xs opacity-80 mt-1 flex items-center gap-1">{sub} <span className="opacity-70">›</span></div>
    </button>
  );
}

function BarChart({ data, onClick }: { data: { label: string; value: number }[]; onClick?: () => void }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className={`flex items-end gap-3 h-40 ${onClick ? "cursor-pointer" : ""}`} onClick={onClick}>
      {data.map((d, i) => (
        <div key={i} className="flex-1 flex flex-col items-center justify-end gap-2 min-w-0">
          <div className="text-[11px] font-semibold text-slate-600 whitespace-nowrap">{fmtIDR(d.value)}</div>
          <div className="w-full rounded-t-lg bg-gradient-to-t from-blue-600 to-blue-400" style={{ height: `${Math.max(6, (d.value / max) * 100)}%` }} />
          <div className="text-[11px] text-slate-400">{d.label}</div>
        </div>
      ))}
    </div>
  );
}

function HBars({ data, onClick }: { data: { label: string; value: number; color: string }[]; onClick?: () => void }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className={`space-y-2 ${onClick ? "cursor-pointer" : ""}`} onClick={onClick}>
      {data.map((d, i) => (
        <div key={i} className="flex items-center gap-2 text-sm">
          <div className="w-24 shrink-0 text-slate-600 truncate">{d.label}</div>
          <div className="flex-1 bg-slate-100 rounded-full h-5 overflow-hidden">
            <div className="h-full rounded-full flex items-center justify-end pr-2 text-[10px] text-white font-medium" style={{ width: `${Math.max(10, (d.value / max) * 100)}%`, background: d.color }}>{fmtIDR(d.value)}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

function Donut({ segments, onClick }: { segments: { label: string; value: number; color: string }[]; onClick?: () => void }) {
  const total = segments.reduce((s, x) => s + x.value, 0) || 1;
  let acc = 0;
  const stops = segments.map((s) => { const a = (acc / total) * 360; acc += s.value; const b = (acc / total) * 360; return `${s.color} ${a}deg ${b}deg`; }).join(", ");
  return (
    <div className={`flex items-center gap-4 ${onClick ? "cursor-pointer" : ""}`} onClick={onClick}>
      <div className="relative w-32 h-32 rounded-full shrink-0" style={{ background: `conic-gradient(${stops})` }}>
        <div className="absolute inset-5 bg-white rounded-full flex flex-col items-center justify-center">
          <div className="text-[10px] text-slate-400">Total AR</div>
          <div className="font-bold text-xs text-slate-700">{fmtIDR(total)}</div>
        </div>
      </div>
      <div className="space-y-1.5 text-sm">
        {segments.map((s, i) => (
          <div key={i} className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-sm" style={{ background: s.color }} />
            <span className="text-slate-600 flex-1">{s.label}</span>
            <span className="font-medium text-slate-700">{fmtIDR(s.value)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Dashboard() {
  const nav = useNavigate();
  const { user } = useAuth();
  const { data } = useQuery({ queryKey: ["dashboard"], queryFn: () => unwrap<DashboardData>(api.get("/reports/dashboard")) });
  const bi = useQuery({ queryKey: ["bi"], queryFn: () => unwrap<Analytics>(api.get("/bi/analytics")) });
  const legal = useQuery({ queryKey: ["legal-ews-dash"], queryFn: () => unwrap<LegalDoc[]>(api.get("/legal/ews")) });

  const k = bi.data?.kpi;
  const aging = bi.data?.aging;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-800">Halo, {user?.fullName?.split(" ")[0]} 👋</h1>
        <p className="text-slate-500">Dashboard monitoring — ketuk kartu untuk membuka datanya.</p>
      </div>

      {/* View cards (clickable) */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <ViewCard icon="💵" label="Total Penjualan" value={fmtIDR(k?.revenue ?? 0)} sub="Lihat penjualan" color="#2563eb" onClick={() => nav("/sales")} />
        <ViewCard icon="💰" label="Piutang (AR)" value={fmtIDR(k?.arOutstanding ?? 0)} sub="Lihat piutang" color="#d97706" onClick={() => nav("/finance/receivables")} />
        <ViewCard icon="🧾" label="Hutang (AP)" value={fmtIDR(k?.apOutstanding ?? 0)} sub="Lihat hutang" color="#dc2626" onClick={() => nav("/finance/receivables")} />
        <ViewCard icon="📦" label="Nilai Persediaan" value={fmtIDR(k?.inventoryValue ?? 0)} sub="Lihat stok" color="#059669" onClick={() => nav("/inventory")} />
        <ViewCard icon="🔄" label="Perputaran Stok" value={`${(k?.turnover ?? 0).toFixed(2)}×`} sub="Lihat laporan" color="#4f46e5" onClick={() => nav("/bi")} />
      </div>

      {/* Charts */}
      <div className="grid lg:grid-cols-2 gap-5">
        <Card className="p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-bold text-slate-800">📈 Tren Penjualan</h3>
            <button onClick={() => nav("/bi")} className="text-xs text-blue-600 hover:underline">Detail ›</button>
          </div>
          {bi.data?.salesTrend.length ? <BarChart data={bi.data.salesTrend.map((t) => ({ label: t.month, value: t.revenue }))} onClick={() => nav("/bi")} /> : <Empty />}
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-bold text-slate-800">⏳ Umur Piutang (AR Aging)</h3>
            <button onClick={() => nav("/finance/receivables")} className="text-xs text-blue-600 hover:underline">Detail ›</button>
          </div>
          {aging ? (
            <Donut
              onClick={() => nav("/finance/receivables")}
              segments={[
                { label: "Belum jatuh tempo", value: aging.current, color: "#059669" },
                { label: "1–30 hari", value: aging.d1_30, color: "#ca8a04" },
                { label: "31–60 hari", value: aging.d31_60, color: "#ea580c" },
                { label: "> 60 hari", value: aging.over60, color: "#dc2626" },
              ]}
            />
          ) : <Empty />}
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-bold text-slate-800">🏆 Top Produk</h3>
            <button onClick={() => nav("/bi")} className="text-xs text-blue-600 hover:underline">Detail ›</button>
          </div>
          {bi.data?.topProducts.length ? <HBars onClick={() => nav("/bi")} data={bi.data.topProducts.slice(0, 5).map((p, i) => ({ label: p.name, value: p.value, color: ["#2563eb", "#0891b2", "#059669", "#ca8a04", "#db2777"][i % 5] }))} /> : <Empty />}
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-bold text-slate-800">🏪 Penjualan per Segmen</h3>
            <button onClick={() => nav("/bi")} className="text-xs text-blue-600 hover:underline">Detail ›</button>
          </div>
          {bi.data?.salesByChannel.length ? <HBars onClick={() => nav("/bi")} data={bi.data.salesByChannel.slice(0, 6).map((c, i) => ({ label: CHANNEL[c.channel] ?? c.channel, value: c.value, color: ["#7c3aed", "#0ea5e9", "#16a34a", "#f59e0b", "#e11d48", "#64748b"][i % 6] }))} /> : <Empty />}
        </Card>
      </div>

      {/* Status panels (clickable rows) */}
      <div className="grid lg:grid-cols-2 gap-5">
        <Card className="p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-bold text-slate-800">🛒 Penjualan Terbaru</h3>
            <button onClick={() => nav("/sales")} className="text-xs text-blue-600 hover:underline">Semua ›</button>
          </div>
          {!data?.recentSalesOrders.length ? <Empty /> : (
            <div className="space-y-1">
              {data.recentSalesOrders.map((so) => (
                <button key={so.id} onClick={() => nav("/sales")} className="w-full flex items-center justify-between text-sm py-2 px-2 -mx-2 rounded-lg hover:bg-slate-50 transition">
                  <div className="text-left"><span className="font-medium text-slate-700">{so.number}</span><span className="text-slate-400 ml-2">{so.customer}</span></div>
                  <div className="flex items-center gap-3"><span className="text-slate-600">{fmtIDR(so.total)}</span><Badge value={so.status} /></div>
                </button>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-bold text-slate-800">⚠️ Stok Menipis</h3>
            <button onClick={() => nav("/inventory")} className="text-xs text-blue-600 hover:underline">Inventori ›</button>
          </div>
          {!data?.lowStock.length ? <Empty msg="Semua stok aman 👍" /> : (
            <div className="space-y-1">
              {data.lowStock.map((s, i) => (
                <button key={i} onClick={() => nav("/inventory")} className="w-full flex items-center justify-between text-sm py-2 px-2 -mx-2 rounded-lg hover:bg-slate-50 transition">
                  <div className="text-left"><span className="font-medium text-slate-700">{s.product}</span><span className="text-slate-400 ml-2">{s.warehouse}</span></div>
                  <span className="text-red-600 font-semibold">{s.qty} / min {s.minStock}</span>
                </button>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Card className="p-5">
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-bold text-slate-800">📜 Dokumen Legal Mendekati Kadaluarsa</h3>
          <button onClick={() => nav("/legal")} className="text-xs text-blue-600 hover:underline">Legal ›</button>
        </div>
        {!legal.data?.length ? <Empty msg="Tidak ada dokumen yang perlu perhatian" /> : (
          <div className="space-y-1">
            {legal.data.slice(0, 6).map((d) => (
              <button key={d.id} onClick={() => nav("/legal")} className="w-full flex items-center justify-between text-sm py-2 px-2 -mx-2 rounded-lg hover:bg-slate-50 transition">
                <div className="text-left"><span className="font-medium text-slate-700">{d.title}</span><span className="text-slate-400 ml-2">{d.entity}</span></div>
                <span className={`font-semibold ${d.daysToExpiry < 0 ? "text-red-700" : d.daysToExpiry <= 30 ? "text-amber-600" : "text-blue-600"}`}>{d.daysToExpiry < 0 ? `lewat ${-d.daysToExpiry} hari` : `${d.daysToExpiry} hari lagi`}</span>
              </button>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
