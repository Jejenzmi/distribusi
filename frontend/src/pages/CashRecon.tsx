import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, unwrap } from "../lib/api";
import { Card, PageHeader, Table, Empty } from "../components/ui";

const rupiah = (n: any) => "Rp " + Number(n || 0).toLocaleString("id-ID");
const todayStr = () => new Date().toISOString().slice(0, 10);

export default function CashRecon() {
  const [date, setDate] = useState(todayStr());
  const q = useQuery({ queryKey: ["cash-recon", date], queryFn: () => unwrap<any>(api.get(`/sfa/cash-recon?date=${date}`)) });
  const d = q.data;

  return (
    <div>
      <PageHeader title="Rekap Setoran Kas Harian" subtitle="Rekonsiliasi penagihan lapangan (tagih) vs setoran salesman (setor) — kasir" />

      <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="px-3 py-2 rounded-xl border-2 border-slate-200 text-sm mb-5" />

      {q.isLoading ? <div className="p-8 text-center text-slate-400">Memuat…</div> : !d ? <Empty msg="Tidak ada data" /> : (
        <>
          <div className="grid grid-cols-3 gap-3 mb-4">
            <Stat label="Total Tagih (collection)" value={rupiah(d.totalCollection)} color="#2563eb" />
            <Stat label="Total Setor (deposit)" value={rupiah(d.totalDeposit)} color="#16a34a" />
            <Stat label="Selisih (setor − tagih)" value={rupiah(d.variance)} color={d.variance < 0 ? "#dc2626" : "#0d9488"} />
          </div>

          <Card>
            {!d.rows?.length ? <Empty msg="Belum ada penagihan/setoran pada tanggal ini" /> : (
              <Table head={["Salesman", "Sesi", "Tagih", "Setor", "Selisih", "Status"]}>
                {d.rows.map((r: any) => {
                  const kurang = r.variance < -0.5;
                  const lebih = r.variance > 0.5;
                  return (
                    <tr key={r.salesmanId} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-medium">{r.name}</td>
                      <td className="px-4 py-3 text-slate-500">{r.sessions}</td>
                      <td className="px-4 py-3">{rupiah(r.collection)}</td>
                      <td className="px-4 py-3">{rupiah(r.deposit)}</td>
                      <td className={`px-4 py-3 font-medium ${kurang ? "text-red-600" : lebih ? "text-amber-600" : "text-green-600"}`}>{rupiah(r.variance)}</td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${kurang ? "bg-red-50 text-red-700" : lebih ? "bg-amber-50 text-amber-700" : "bg-green-50 text-green-700"}`}>
                          {kurang ? "Kurang setor" : lebih ? "Lebih setor" : "Cocok"}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </Table>
            )}
          </Card>
          <p className="text-xs text-slate-400 mt-3">Tagih = total penagihan lapangan (SfaCollection) hari itu. Setor = setoran saat absen akhir hari (WorkSession). Selisih negatif = salesman belum menyetor penuh.</p>
        </>
      )}
    </div>
  );
}

function Stat({ label, value, color }: { label: string; value: string; color: string }) {
  return <div className="rounded-2xl p-4 text-white shadow-md" style={{ background: `linear-gradient(135deg, ${color}, ${color}cc)` }}><div className="text-xs opacity-90">{label}</div><div className="text-xl font-extrabold mt-1">{value}</div></div>;
}
