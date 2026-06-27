import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, unwrap } from "../../lib/api";
import { Card, PageHeader, Button, Input, fmtIDR } from "../../components/ui";

function Row({ label, value, bold, indent }: { label: string; value: number; bold?: boolean; indent?: boolean }) {
  return (
    <div className={`flex justify-between py-1.5 ${bold ? "font-bold border-t border-slate-200 mt-1 pt-2" : ""}`}>
      <span className={`${indent ? "pl-4 text-slate-600" : "text-slate-700"} text-sm`}>{label}</span>
      <span className="text-sm tabular-nums">{fmtIDR(value)}</span>
    </div>
  );
}

export default function Statements() {
  const now = new Date();
  const [tab, setTab] = useState<"pl" | "bs">("pl");
  const [period, setPeriod] = useState(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`);
  const [asOf, setAsOf] = useState(now.toISOString().slice(0, 10));

  const pl = useQuery({ queryKey: ["income-statement", period], queryFn: () => unwrap<any>(api.get(`/finance/income-statement?period=${period}`)), enabled: tab === "pl" });
  const bs = useQuery({ queryKey: ["balance-sheet", asOf], queryFn: () => unwrap<any>(api.get(`/finance/balance-sheet?asOf=${asOf}`)), enabled: tab === "bs" });

  return (
    <div>
      <PageHeader title="Laporan Keuangan" subtitle="Laba-Rugi & Neraca dari jurnal (double-entry)" />
      <div className="flex gap-2 mb-4">
        <Button variant={tab === "pl" ? "primary" : "secondary"} onClick={() => setTab("pl")}>📈 Laba-Rugi</Button>
        <Button variant={tab === "bs" ? "primary" : "secondary"} onClick={() => setTab("bs")}>⚖️ Neraca</Button>
      </div>

      {tab === "pl" && (
        <Card className="p-6 max-w-2xl">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-bold text-slate-800">Laporan Laba-Rugi</h2>
            <Input type="month" value={period} onChange={(e) => setPeriod(e.target.value)} className="w-44" />
          </div>
          {pl.isLoading || !pl.data ? <div className="text-center text-slate-400 py-8">Memuat...</div> : (
            <div>
              <div className="text-xs font-bold text-teal-700 uppercase mb-1">Pendapatan</div>
              {pl.data.revenue.length === 0 ? <div className="text-sm text-slate-400 pl-4">—</div> : pl.data.revenue.map((r: any) => <Row key={r.code} label={`${r.code} ${r.name}`} value={r.amount} indent />)}
              <Row label="Total Pendapatan" value={pl.data.totalRevenue} bold />

              <div className="text-xs font-bold text-rose-700 uppercase mb-1 mt-5">Beban</div>
              {pl.data.expense.length === 0 ? <div className="text-sm text-slate-400 pl-4">—</div> : pl.data.expense.map((r: any) => <Row key={r.code} label={`${r.code} ${r.name}`} value={r.amount} indent />)}
              <Row label="Total Beban" value={pl.data.totalExpense} bold />

              <div className={`flex justify-between mt-4 pt-3 border-t-2 border-slate-300 font-extrabold text-lg ${pl.data.netIncome >= 0 ? "text-green-700" : "text-red-600"}`}>
                <span>LABA (RUGI) BERSIH</span><span className="tabular-nums">{fmtIDR(pl.data.netIncome)}</span>
              </div>
            </div>
          )}
        </Card>
      )}

      {tab === "bs" && (
        <Card className="p-6 max-w-2xl">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-bold text-slate-800">Neraca (Balance Sheet)</h2>
            <Input type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} className="w-44" />
          </div>
          {bs.isLoading || !bs.data ? <div className="text-center text-slate-400 py-8">Memuat...</div> : (
            <div>
              <div className="text-xs font-bold text-blue-700 uppercase mb-1">Aset</div>
              {bs.data.assets.map((r: any) => <Row key={r.code} label={`${r.code} ${r.name}`} value={r.amount} indent />)}
              <Row label="Total Aset" value={bs.data.totalAssets} bold />

              <div className="text-xs font-bold text-amber-700 uppercase mb-1 mt-5">Kewajiban</div>
              {bs.data.liabilities.length === 0 ? <div className="text-sm text-slate-400 pl-4">—</div> : bs.data.liabilities.map((r: any) => <Row key={r.code} label={`${r.code} ${r.name}`} value={r.amount} indent />)}
              <Row label="Total Kewajiban" value={bs.data.totalLiabilities} bold />

              <div className="text-xs font-bold text-purple-700 uppercase mb-1 mt-5">Ekuitas</div>
              {bs.data.equity.map((r: any) => <Row key={r.code} label={`${r.code} ${r.name}`} value={r.amount} indent />)}
              <Row label="Laba (Rugi) Tahun Berjalan" value={bs.data.currentEarnings} indent />
              <Row label="Total Ekuitas" value={bs.data.totalEquity} bold />

              <div className="flex justify-between mt-4 pt-3 border-t-2 border-slate-300 font-extrabold">
                <span>TOTAL KEWAJIBAN + EKUITAS</span><span className="tabular-nums">{fmtIDR(bs.data.totalLiabilities + bs.data.totalEquity)}</span>
              </div>
              <div className={`mt-3 text-center text-sm font-semibold rounded-xl py-2 ${bs.data.balanced ? "bg-green-50 text-green-700" : "bg-red-50 text-red-600"}`}>
                {bs.data.balanced ? "✅ Seimbang (Aset = Kewajiban + Ekuitas)" : "❌ Tidak seimbang — cek jurnal"}
              </div>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
