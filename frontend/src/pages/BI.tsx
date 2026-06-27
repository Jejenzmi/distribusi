import { useQuery } from "@tanstack/react-query";
import { api, unwrap } from "../lib/api";
import { Card, PageHeader, fmtIDR } from "../components/ui";

interface Analytics {
  kpi: { revenue: number; arOutstanding: number; apOutstanding: number; inventoryValue: number; turnover: number; customers: number };
  salesTrend: { month: string; revenue: number; invoices: number }[];
  topProducts: { name: string; sku: string; qty: number; value: number }[];
  salesByChannel: { channel: string; value: number }[];
  aging: { current: number; d1_30: number; d31_60: number; over60: number };
}

const CHANNEL_LABEL: Record<string, string> = {
  SUPERMARKET: "Supermarket", MINIMARKET: "Minimarket", PASAR: "Pasar", APOTEK: "Apotek",
  TOKO_OBAT: "Toko Obat", SALON: "Salon", RUMAH_SAKIT: "Rumah Sakit", KLINIK: "Klinik", LAINNYA: "Lainnya",
};
const PALETTE = ["#16518f", "#2563eb", "#0891b2", "#059669", "#ca8a04", "#dc2626", "#7c3aed", "#db2777", "#64748b"];

function Stat({ label, value, color = "text-slate-700" }: { label: string; value: string; color?: string }) {
  return <Card className="p-4"><div className="text-xs text-slate-500">{label}</div><div className={`text-xl font-bold mt-1 ${color}`}>{value}</div></Card>;
}

function Bars({ data }: { data: { label: string; value: number; color?: string }[] }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="space-y-2">
      {data.map((d, i) => (
        <div key={i} className="flex items-center gap-3 text-sm">
          <div className="w-28 shrink-0 text-slate-600 truncate">{d.label}</div>
          <div className="flex-1 bg-slate-100 rounded-full h-5 overflow-hidden">
            <div className="h-full rounded-full flex items-center justify-end pr-2 text-[10px] text-white font-medium"
                 style={{ width: `${Math.max(8, (d.value / max) * 100)}%`, background: d.color ?? PALETTE[i % PALETTE.length] }}>
              {fmtIDR(d.value)}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export default function BI() {
  const { data, isLoading } = useQuery({ queryKey: ["bi"], queryFn: () => unwrap<Analytics>(api.get("/bi/analytics")) });
  if (isLoading || !data) return <div className="text-slate-400">Memuat analitik...</div>;

  const totalAging = data.aging.current + data.aging.d1_30 + data.aging.d31_60 + data.aging.over60;
  const agingRows = [
    { label: "Belum jatuh tempo", value: data.aging.current, color: "#059669" },
    { label: "1–30 hari", value: data.aging.d1_30, color: "#ca8a04" },
    { label: "31–60 hari", value: data.aging.d31_60, color: "#ea580c" },
    { label: "> 60 hari", value: data.aging.over60, color: "#dc2626" },
  ];
  const trendMax = Math.max(1, ...data.salesTrend.map((t) => t.revenue));

  return (
    <div>
      <PageHeader title="Laporan & Business Intelligence" subtitle="Analitik penjualan, produk, channel, piutang & perputaran stok" />

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mb-5">
        <Stat label="Total Penjualan" value={fmtIDR(data.kpi.revenue)} color="text-blue-700" />
        <Stat label="Nilai Persediaan" value={fmtIDR(data.kpi.inventoryValue)} color="text-slate-700" />
        <Stat label="Perputaran Stok" value={`${data.kpi.turnover.toFixed(2)}×`} color="text-emerald-600" />
        <Stat label="Piutang (AR)" value={fmtIDR(data.kpi.arOutstanding)} color="text-amber-600" />
        <Stat label="Hutang (AP)" value={fmtIDR(data.kpi.apOutstanding)} color="text-red-600" />
      </div>

      <div className="grid lg:grid-cols-2 gap-5">
        <Card className="p-5">
          <h3 className="font-semibold text-slate-800 mb-4">Tren Penjualan per Bulan</h3>
          <div className="flex items-end gap-3 h-44">
            {data.salesTrend.map((t) => (
              <div key={t.month} className="flex-1 flex flex-col items-center justify-end gap-2">
                <div className="text-xs font-medium text-slate-600">{fmtIDR(t.revenue)}</div>
                <div className="w-full bg-blue-600 rounded-t-lg" style={{ height: `${Math.max(6, (t.revenue / trendMax) * 100)}%` }} />
                <div className="text-xs text-slate-400">{t.month}</div>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-5">
          <h3 className="font-semibold text-slate-800 mb-4">Penjualan per Segmen Outlet</h3>
          <Bars data={data.salesByChannel.map((c) => ({ label: CHANNEL_LABEL[c.channel] ?? c.channel, value: c.value }))} />
        </Card>

        <Card className="p-5">
          <h3 className="font-semibold text-slate-800 mb-4">Top Produk (nilai penjualan)</h3>
          <Bars data={data.topProducts.map((p) => ({ label: p.name, value: p.value }))} />
        </Card>

        <Card className="p-5">
          <h3 className="font-semibold text-slate-800 mb-4">Umur Piutang (AR Aging)</h3>
          <Bars data={agingRows} />
          <div className="mt-3 pt-3 border-t border-slate-100 flex justify-between text-sm">
            <span className="text-slate-500">Total Piutang</span>
            <span className="font-semibold">{fmtIDR(totalAging)}</span>
          </div>
        </Card>
      </div>
    </div>
  );
}
