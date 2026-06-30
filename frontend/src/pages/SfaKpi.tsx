import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, unwrap } from "../lib/api";
import { Card, PageHeader, Table, Empty } from "../components/ui";

const rupiah = (n: number) => "Rp " + (n || 0).toLocaleString("id-ID");
function monthStart() { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1).toISOString().slice(0, 10); }
function todayStr() { return new Date().toISOString().slice(0, 10); }

export default function SfaKpi() {
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(todayStr());
  const kpi = useQuery({ queryKey: ["sfa-kpi", from, to], queryFn: () => unwrap<any>(api.get(`/sfa/kpi?from=${from}&to=${to}`)) });
  const d = kpi.data;

  return (
    <div>
      <PageHeader title="Dashboard KPI SFA" subtitle="Efektivitas kunjungan salesman: Call Rate, Strike Rate, Drop Size, Coverage" />

      <div className="flex flex-wrap gap-2 mb-5 items-center">
        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="px-3 py-2 rounded-xl border-2 border-slate-200 text-sm" />
        <span className="text-slate-400">s/d</span>
        <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="px-3 py-2 rounded-xl border-2 border-slate-200 text-sm" />
      </div>

      {kpi.isLoading ? <div className="p-8 text-center text-slate-400">Memuat…</div> : !d ? <Empty msg="Tidak ada data" /> : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
            <Kpi label="Call Rate" value={`${d.callRate}%`} sub={`${d.totalCall}/${d.planned} kunjungan`} color="#2563eb" hint="Realisasi vs rencana kunjungan" />
            <Kpi label="Strike Rate" value={`${d.strikeRate}%`} sub={`${d.effectiveCall}/${d.totalCall} efektif`} color="#16a34a" hint="Kunjungan yang menghasilkan order (EC÷TC)" />
            <Kpi label="Drop Size" value={rupiah(d.dropSize)} sub="rata-rata / call efektif" color="#d97706" hint="Nilai order rata-rata per kunjungan efektif" />
            <Kpi label="Coverage" value={`${d.coverage}%`} sub={`${d.outletsVisited}/${d.totalOutlets} outlet`} color="#0d9488" hint="Outlet terjangkau dari total outlet aktif" />
          </div>

          <div className="grid grid-cols-3 gap-3 mb-6">
            <Mini label="Rencana (Plan Call)" value={d.planned} />
            <Mini label="Total Call (TC)" value={d.totalCall} />
            <Mini label="Effective Call (EC)" value={d.effectiveCall} />
          </div>

          <Card>
            <div className="px-4 pt-4 font-semibold text-slate-700">Rincian per Salesman</div>
            {!d.perSalesman?.length ? <Empty msg="Belum ada kunjungan pada periode ini" /> : (
              <Table head={["Salesman", "Plan", "TC", "EC", "Call Rate", "Strike Rate", "Drop Size", "Outlet"]}>
                {d.perSalesman.map((s: any, i: number) => (
                  <tr key={i} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium">{s.name}</td>
                    <td className="px-4 py-3">{s.planned}</td>
                    <td className="px-4 py-3">{s.totalCall}</td>
                    <td className="px-4 py-3">{s.effectiveCall}</td>
                    <td className="px-4 py-3"><Bar pct={s.callRate} color="#2563eb" /></td>
                    <td className="px-4 py-3"><Bar pct={s.strikeRate} color="#16a34a" /></td>
                    <td className="px-4 py-3 text-slate-600">{rupiah(s.dropSize)}</td>
                    <td className="px-4 py-3">{s.outletsVisited}</td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>
          <p className="text-xs text-slate-400 mt-3">EC (Effective Call) = kunjungan yang pada hari sama menghasilkan Sales Order untuk outlet tersebut. Drop Size = total nilai order EC ÷ jumlah EC.</p>
        </>
      )}
    </div>
  );
}

function Kpi({ label, value, sub, color, hint }: { label: string; value: string; sub: string; color: string; hint: string }) {
  return (
    <div className="rounded-2xl p-4 text-white shadow-md" style={{ background: `linear-gradient(135deg, ${color}, ${color}cc)` }} title={hint}>
      <div className="text-xs opacity-90">{label}</div>
      <div className="text-2xl font-extrabold mt-1">{value}</div>
      <div className="text-[11px] opacity-80 mt-0.5">{sub}</div>
    </div>
  );
}
function Mini({ label, value }: { label: string; value: number }) {
  return <Card className="p-3 text-center"><div className="text-2xl font-bold text-slate-800">{value}</div><div className="text-xs text-slate-500">{label}</div></Card>;
}
function Bar({ pct, color }: { pct: number; color: string }) {
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden min-w-[40px]"><div className="h-full rounded-full" style={{ width: `${Math.min(pct, 100)}%`, background: color }} /></div>
      <span className="text-xs text-slate-600 w-9 text-right">{pct}%</span>
    </div>
  );
}
