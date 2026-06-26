import { useQuery } from "@tanstack/react-query";
import { api, unwrap } from "../lib/api";
import { Card, PageHeader, Badge, Empty, fmtIDR } from "../components/ui";

interface DashboardData {
  counts: { products: number; customers: number; vendors: number; salesOrders: number; purchaseOrders: number };
  finance: { arOutstanding: number; apOutstanding: number; salesTotal: number };
  lowStock: { product: string; warehouse: string; qty: number; minStock: number }[];
  recentSalesOrders: { id: string; number: string; customer: string; total: number; status: string }[];
}

function Stat({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <Card className="p-4">
      <div className="text-xs text-slate-500">{label}</div>
      <div className={`text-2xl font-bold mt-1 ${color}`}>{value}</div>
    </Card>
  );
}

interface LegalDoc { id: string; title: string; entity: string; expiryDate: string; daysToExpiry: number; ewsLevel: string }

export default function Dashboard() {
  const { data, isLoading } = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => unwrap<DashboardData>(api.get("/reports/dashboard")),
  });
  const legal = useQuery({
    queryKey: ["legal-ews-dash"],
    queryFn: () => unwrap<LegalDoc[]>(api.get("/legal/ews")),
  });

  if (isLoading || !data) return <div className="text-slate-400">Memuat dashboard...</div>;

  return (
    <div>
      <PageHeader title="Dashboard" subtitle="Ringkasan operasional & keuangan" />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
        <Stat label="Total Penjualan" value={fmtIDR(data.finance.salesTotal)} color="text-blue-700" />
        <Stat label="Piutang (AR)" value={fmtIDR(data.finance.arOutstanding)} color="text-amber-600" />
        <Stat label="Hutang (AP)" value={fmtIDR(data.finance.apOutstanding)} color="text-red-600" />
        <Stat label="Produk" value={String(data.counts.products)} color="text-slate-700" />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <Stat label="Sales Order" value={String(data.counts.salesOrders)} color="text-slate-700" />
        <Stat label="Purchase Order" value={String(data.counts.purchaseOrders)} color="text-slate-700" />
        <Stat label="Pelanggan" value={String(data.counts.customers)} color="text-slate-700" />
        <Stat label="Vendor" value={String(data.counts.vendors)} color="text-slate-700" />
      </div>

      <div className="grid lg:grid-cols-2 gap-5">
        <Card className="p-5">
          <h3 className="font-semibold text-slate-800 mb-3">Sales Order Terbaru</h3>
          {data.recentSalesOrders.length === 0 ? (
            <Empty />
          ) : (
            <div className="space-y-2">
              {data.recentSalesOrders.map((so) => (
                <div key={so.id} className="flex items-center justify-between text-sm py-1.5 border-b border-slate-50 last:border-0">
                  <div>
                    <span className="font-medium text-slate-700">{so.number}</span>
                    <span className="text-slate-400 ml-2">{so.customer}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-slate-600">{fmtIDR(so.total)}</span>
                    <Badge value={so.status} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-5">
          <h3 className="font-semibold text-slate-800 mb-3">⚠️ Stok Menipis (EWS)</h3>
          {data.lowStock.length === 0 ? (
            <Empty msg="Semua stok aman" />
          ) : (
            <div className="space-y-2">
              {data.lowStock.map((s, i) => (
                <div key={i} className="flex items-center justify-between text-sm py-1.5 border-b border-slate-50 last:border-0">
                  <div>
                    <span className="font-medium text-slate-700">{s.product}</span>
                    <span className="text-slate-400 ml-2">{s.warehouse}</span>
                  </div>
                  <span className="text-red-600 font-medium">{s.qty} / min {s.minStock}</span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Card className="p-5 mt-5">
        <h3 className="font-semibold text-slate-800 mb-3">📜 Dokumen Legal Mendekati Kadaluarsa (EWS)</h3>
        {!legal.data?.length ? (
          <Empty msg="Tidak ada dokumen yang perlu perhatian" />
        ) : (
          <div className="space-y-2">
            {legal.data.slice(0, 6).map((d) => (
              <div key={d.id} className="flex items-center justify-between text-sm py-1.5 border-b border-slate-50 last:border-0">
                <div>
                  <span className="font-medium text-slate-700">{d.title}</span>
                  <span className="text-slate-400 ml-2">{d.entity}</span>
                </div>
                <span className={`font-medium ${d.daysToExpiry < 0 ? "text-red-700" : d.daysToExpiry <= 30 ? "text-amber-600" : "text-blue-600"}`}>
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
