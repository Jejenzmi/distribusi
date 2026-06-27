import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap, apiError } from "../../lib/api";
import { Button, Card, Empty, PageHeader, Table, Badge, fmtDate } from "../../components/ui";
import { useAuth } from "../../store/auth";

interface Correction {
  id: string; reason: string; status: string; requestedAt: string; approvedAt?: string; rejectNote?: string;
  entry?: { number: string; memo?: string };
}

export default function Corrections() {
  const qc = useQueryClient();
  const isAdmin = useAuth((s) => s.user?.role === "admin");
  const [err, setErr] = useState("");
  const list = useQuery({ queryKey: ["corrections"], queryFn: () => unwrap<Correction[]>(api.get("/finance/corrections")) });

  const act = useMutation({
    mutationFn: ({ id, action, note }: { id: string; action: string; note?: string }) => unwrap(api.post(`/finance/corrections/${id}/${action}`, { note })),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["corrections"] }); qc.invalidateQueries({ queryKey: ["journals"] }); setErr(""); },
    onError: (e) => setErr(apiError(e)),
  });

  return (
    <div>
      <PageHeader title="Koreksi Jurnal (Error Correction)" subtitle="Jurnal terposting tidak diedit langsung — diajukan koreksi & disetujui atasan (jurnal pembalik)" />
      <div className="mb-4 text-sm bg-blue-50 border border-blue-100 text-blue-800 rounded-xl px-4 py-3">
        ℹ️ Ajukan koreksi dari menu <b>Jurnal &amp; Buku Besar</b> (tombol "Ajukan Koreksi" per jurnal). Persetujuan hanya oleh <b>admin/atasan</b>.
      </div>
      {err && <div className="mb-4 text-sm bg-red-50 border border-red-100 text-red-600 rounded-xl px-4 py-2">{err}</div>}

      <Card>
        {list.isLoading ? <div className="p-8 text-center text-slate-400">Memuat...</div> : !list.data?.length ? <Empty msg="Belum ada pengajuan koreksi" /> : (
          <Table head={["Jurnal", "Alasan", "Diajukan", "Status", ""]}>
            {list.data.map((c) => (
              <tr key={c.id} className="hover:bg-slate-50">
                <td className="px-4 py-3 font-medium">{c.entry?.number ?? "-"}<div className="text-xs text-slate-400 font-normal">{c.entry?.memo}</div></td>
                <td className="px-4 py-3">{c.reason}{c.rejectNote && <div className="text-xs text-red-500">Ditolak: {c.rejectNote}</div>}</td>
                <td className="px-4 py-3 text-slate-500">{fmtDate(c.requestedAt)}</td>
                <td className="px-4 py-3"><Badge value={c.status === "APPROVED" ? "PAID" : c.status === "REJECTED" ? "CANCELLED" : "PARTIAL"} /> <span className="text-xs text-slate-500 ml-1">{c.status}</span></td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  {c.status === "PENDING" && isAdmin && (
                    <>
                      <Button variant="primary" disabled={act.isPending} onClick={() => { if (confirm("Setujui koreksi? Sistem akan posting jurnal pembalik.")) act.mutate({ id: c.id, action: "approve" }); }}>✓ Setujui</Button>
                      <Button variant="ghost" disabled={act.isPending} onClick={() => { const note = prompt("Alasan menolak:") ?? ""; act.mutate({ id: c.id, action: "reject", note }); }}>Tolak</Button>
                    </>
                  )}
                  {c.status === "PENDING" && !isAdmin && <span className="text-xs text-amber-600">menunggu persetujuan atasan</span>}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </div>
  );
}
