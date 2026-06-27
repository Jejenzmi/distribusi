import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap, apiError } from "../../lib/api";
import { Button, Card, Empty, PageHeader, Table, fmtIDR, fmtDate } from "../../components/ui";

interface Line { id: string; debit: string; credit: string; account: { code: string; name: string } }
interface Entry { id: string; number: string; memo?: string; refType?: string; createdAt: string; lines: Line[] }
interface LedgerRow { id: string; code: string; name: string; type: string; debit: number; credit: number; balance: number }

export default function Journals() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<"journal" | "ledger">("ledger");
  const journals = useQuery({ queryKey: ["journals"], queryFn: () => unwrap<Entry[]>(api.get("/finance/journals")), enabled: tab === "journal" });
  const requestCorrection = useMutation({
    mutationFn: ({ entryId, reason }: { entryId: string; reason: string }) => unwrap(api.post("/finance/corrections", { entryId, reason })),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["corrections"] }); alert("Pengajuan koreksi terkirim. Menunggu persetujuan atasan."); },
    onError: (e) => alert(apiError(e)),
  });
  const ledger = useQuery({ queryKey: ["ledger"], queryFn: () => unwrap<LedgerRow[]>(api.get("/finance/ledger")), enabled: tab === "ledger" });

  const totalD = ledger.data?.reduce((s, r) => s + r.debit, 0) ?? 0;
  const totalC = ledger.data?.reduce((s, r) => s + r.credit, 0) ?? 0;

  return (
    <div>
      <PageHeader title="Jurnal & Buku Besar" subtitle="Posting otomatis dari transaksi" />
      <div className="flex gap-2 mb-4">
        <Button variant={tab === "ledger" ? "primary" : "secondary"} onClick={() => setTab("ledger")}>Buku Besar (Neraca Saldo)</Button>
        <Button variant={tab === "journal" ? "primary" : "secondary"} onClick={() => setTab("journal")}>Jurnal Umum</Button>
      </div>

      {tab === "ledger" && (
        <Card>
          {ledger.isLoading ? <div className="p-8 text-center text-slate-400">Memuat...</div> : !ledger.data?.length ? <Empty /> : (
            <Table head={["Kode", "Akun", "Debit", "Kredit", "Saldo"]}>
              {ledger.data.filter((r) => r.debit || r.credit).map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-medium">{r.code}</td>
                  <td className="px-4 py-3">{r.name}</td>
                  <td className="px-4 py-3">{r.debit ? fmtIDR(r.debit) : "-"}</td>
                  <td className="px-4 py-3">{r.credit ? fmtIDR(r.credit) : "-"}</td>
                  <td className="px-4 py-3 font-medium">{fmtIDR(r.balance)}</td>
                </tr>
              ))}
              <tr className="bg-slate-50 font-semibold">
                <td className="px-4 py-3" colSpan={2}>TOTAL</td>
                <td className="px-4 py-3">{fmtIDR(totalD)}</td>
                <td className="px-4 py-3">{fmtIDR(totalC)}</td>
                <td className="px-4 py-3">{Math.abs(totalD - totalC) < 0.01 ? "✓ Balance" : "⚠ Tidak balance"}</td>
              </tr>
            </Table>
          )}
        </Card>
      )}

      {tab === "journal" && (
        <div className="space-y-3">
          {journals.isLoading ? <div className="p-8 text-center text-slate-400">Memuat...</div> : !journals.data?.length ? <Empty /> : (
            journals.data.map((e) => (
              <Card key={e.id} className="p-4">
                <div className="flex justify-between items-center mb-2">
                  <div><span className="font-medium">{e.number}</span> <span className="text-slate-400 text-sm ml-2">{e.memo}</span></div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-slate-400">{fmtDate(e.createdAt)} · {e.refType}</span>
                    {e.refType !== "KOREKSI" && (
                      <Button variant="ghost" onClick={() => { const reason = prompt("Alasan koreksi jurnal " + e.number + ":"); if (reason && reason.length >= 3) requestCorrection.mutate({ entryId: e.id, reason }); }}>✏️ Ajukan Koreksi</Button>
                    )}
                  </div>
                </div>
                <table className="w-full text-sm">
                  <tbody>
                    {e.lines.map((l) => (
                      <tr key={l.id}>
                        <td className="py-1 text-slate-600">{l.account.code} — {l.account.name}</td>
                        <td className="py-1 text-right w-32">{Number(l.debit) ? fmtIDR(l.debit) : ""}</td>
                        <td className="py-1 text-right w-32 text-slate-500">{Number(l.credit) ? fmtIDR(l.credit) : ""}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            ))
          )}
        </div>
      )}
    </div>
  );
}
