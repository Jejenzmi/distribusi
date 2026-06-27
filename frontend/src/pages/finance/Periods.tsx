import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap, apiError } from "../../lib/api";
import { Button, Card, ConfirmDialog, Empty, Modal, PageHeader, Table, fmtIDR, fmtDate } from "../../components/ui";

interface Period { period: string; status: string; closedAt?: string | null; netIncome?: number | null }
interface SnapRow { code: string; name: string; type: string; debit: number; credit: number; balance: number }
interface Snapshot { period: string; closedAt: string; netIncome: number; snapshot: SnapRow[] }

export default function Periods() {
  const qc = useQueryClient();
  const [confirm, setConfirm] = useState<{ period: string; action: "close" | "open" } | null>(null);
  const [snapOf, setSnapOf] = useState<string | null>(null);
  const [err, setErr] = useState("");

  const periods = useQuery({ queryKey: ["periods"], queryFn: () => unwrap<Period[]>(api.get("/finance/periods")) });
  const snap = useQuery({ queryKey: ["snapshot", snapOf], queryFn: () => unwrap<Snapshot>(api.get(`/finance/periods/${snapOf}/snapshot`)), enabled: !!snapOf });

  const act = useMutation({
    mutationFn: ({ period, action }: { period: string; action: string }) => unwrap(api.post(`/finance/periods/${period}/${action}`)),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["periods"] }); qc.invalidateQueries({ queryKey: ["ledger"] }); setConfirm(null); setErr(""); },
    onError: (e) => setErr(apiError(e)),
  });

  return (
    <div>
      <PageHeader title="Buka / Tutup Buku" subtitle="Penutupan periode akuntansi — data periode tertutup terkunci & tersimpan permanen (immutable)" />

      <Card>
        {periods.isLoading ? <div className="p-8 text-center text-slate-400">Memuat...</div> : !periods.data?.length ? <Empty /> : (
          <Table head={["Periode", "Status", "Laba/Rugi Bersih", "Ditutup", "Aksi"]}>
            {periods.data.map((p) => (
              <tr key={p.period} className="hover:bg-slate-50">
                <td className="px-4 py-3 font-medium">{p.period}</td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${p.status === "CLOSED" ? "bg-red-100 text-red-700" : "bg-green-100 text-green-700"}`}>
                    {p.status === "CLOSED" ? "Tutup Buku" : "Buku Terbuka"}
                  </span>
                </td>
                <td className={`px-4 py-3 ${p.netIncome != null && p.netIncome < 0 ? "text-red-600" : "text-slate-700"}`}>
                  {p.netIncome != null ? fmtIDR(p.netIncome) : "-"}
                </td>
                <td className="px-4 py-3 text-slate-500">{p.closedAt ? fmtDate(p.closedAt) : "-"}</td>
                <td className="px-4 py-3 whitespace-nowrap">
                  {p.status === "OPEN" ? (
                    <Button variant="danger" onClick={() => { setErr(""); setConfirm({ period: p.period, action: "close" }); }}>Tutup Buku</Button>
                  ) : (
                    <>
                      <Button variant="ghost" onClick={() => setSnapOf(p.period)}>Lihat Snapshot</Button>
                      <Button variant="secondary" onClick={() => { setErr(""); setConfirm({ period: p.period, action: "open" }); }}>Buka Kembali</Button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>

      <ConfirmDialog
        open={!!confirm}
        icon={confirm?.action === "close" ? "🔒" : "🔓"}
        variant={confirm?.action === "close" ? "danger" : "primary"}
        title={confirm?.action === "close" ? `Tutup Buku ${confirm?.period}?` : `Buka Kembali ${confirm?.period}?`}
        message={
          confirm?.action === "close" ? (
            <>Jurnal penutup dibuat, laba/rugi dipindah ke <b>Laba Ditahan</b>, dan periode <b>dikunci</b>. Transaksi periode ini tidak bisa lagi diubah/diposting.{err && <div className="text-red-600 mt-2">{err}</div>}</>
          ) : (
            <>Periode dibuka kembali untuk koreksi. Jurnal penutup dihapus agar bisa ditutup ulang.{err && <div className="text-red-600 mt-2">{err}</div>}</>
          )
        }
        confirmLabel={confirm?.action === "close" ? "Ya, Tutup Buku" : "Ya, Buka"}
        loading={act.isPending}
        onConfirm={() => confirm && act.mutate(confirm)}
        onClose={() => setConfirm(null)}
      />

      {snapOf && snap.data && (
        <Modal title={`Snapshot Cut-off ${snap.data.period}`} onClose={() => setSnapOf(null)}>
          <div className="space-y-3">
            <div className="bg-slate-50 rounded-lg p-3 text-sm flex justify-between">
              <span className="text-slate-500">Ditutup {fmtDate(snap.data.closedAt)}</span>
              <span>Laba/Rugi Bersih: <b className={snap.data.netIncome < 0 ? "text-red-600" : ""}>{fmtIDR(snap.data.netIncome)}</b></span>
            </div>
            <p className="text-xs text-slate-400">Neraca saldo per tanggal cut-off — tersimpan permanen, tidak berubah meski ada transaksi di bulan berikutnya.</p>
            <Table head={["Kode", "Akun", "Saldo"]}>
              {snap.data.snapshot.filter((a) => Math.abs(a.balance) > 0.01).map((a) => (
                <tr key={a.code}>
                  <td className="px-4 py-2 font-medium">{a.code}</td>
                  <td className="px-4 py-2">{a.name}</td>
                  <td className={`px-4 py-2 ${a.balance < 0 ? "text-slate-500" : ""}`}>{fmtIDR(a.balance)}</td>
                </tr>
              ))}
            </Table>
          </div>
        </Modal>
      )}
    </div>
  );
}
