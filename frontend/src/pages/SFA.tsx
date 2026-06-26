import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap, apiError } from "../lib/api";
import { useOptions } from "../components/CrudPage";
import { Button, Card, Empty, Field, Input, Modal, PageHeader, Select, Table, fmtIDR } from "../components/ui";

interface Perf { salesmanId: string; code: string; name: string; area?: string; target: number; realisasi: number; achievement: number; commissionRate: number; commission: number; orderCount: number; visitCount: number }
interface Salesman { id: string; code: string; name: string; phone?: string; area?: string; commissionRate: string }
interface Visit { id: string; customerName?: string; purpose: string; result?: string; checkInAt: string; salesman: { name: string; code: string } }

const PURPOSE: Record<string, string> = { KANVASING: "Kanvasing", TAKING_ORDER: "Taking Order", COLLECTION: "Penagihan", SURVEY: "Survei" };
const PERIOD = "2026-06";

function Bar({ pct }: { pct: number }) {
  const color = pct >= 100 ? "bg-green-500" : pct >= 60 ? "bg-blue-500" : pct >= 30 ? "bg-amber-500" : "bg-red-500";
  return (
    <div className="flex items-center gap-2">
      <div className="w-28 h-2 bg-slate-200 rounded-full overflow-hidden"><div className={`h-full ${color}`} style={{ width: `${Math.min(100, pct)}%` }} /></div>
      <span className="text-xs font-medium tabular-nums">{pct.toFixed(1)}%</span>
    </div>
  );
}

export default function SFA() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<"kinerja" | "salesman" | "kunjungan">("kinerja");
  const [openSm, setOpenSm] = useState(false);
  const [openVisit, setOpenVisit] = useState(false);
  const [openTarget, setOpenTarget] = useState<Salesman | null>(null);
  const [smForm, setSmForm] = useState<any>({ commissionRate: 2 });
  const [visit, setVisit] = useState<any>({ purpose: "KANVASING" });
  const [targetAmount, setTargetAmount] = useState("");
  const [error, setError] = useState("");

  const perf = useQuery({ queryKey: ["sfa-perf", PERIOD], queryFn: () => unwrap<Perf[]>(api.get("/sfa/performance", { params: { period: PERIOD } })), enabled: tab === "kinerja" });
  const salesmen = useQuery({ queryKey: ["salesmen"], queryFn: () => unwrap<Salesman[]>(api.get("/sfa/salesmen")) });
  const visits = useQuery({ queryKey: ["visits"], queryFn: () => unwrap<Visit[]>(api.get("/sfa/visits")), enabled: tab === "kunjungan" });
  const smOptions = useOptions("/sfa/salesmen", "salesmen", (s) => ({ value: s.id, label: `${s.code} — ${s.name}` }));

  const invalidate = () => ["sfa-perf", "salesmen", "visits"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));

  const createSm = useMutation({
    mutationFn: () => unwrap(api.post("/sfa/salesmen", { ...smForm, commissionRate: Number(smForm.commissionRate) / 100 })),
    onSuccess: () => { invalidate(); setOpenSm(false); setSmForm({ commissionRate: 2 }); setError(""); },
    onError: (e) => setError(apiError(e)),
  });
  const setTarget = useMutation({
    mutationFn: () => unwrap(api.post("/sfa/targets", { salesmanId: openTarget!.id, period: PERIOD, targetAmount: Number(targetAmount) })),
    onSuccess: () => { invalidate(); setOpenTarget(null); setTargetAmount(""); },
    onError: (e) => alert(apiError(e)),
  });
  const checkIn = useMutation({
    mutationFn: () => unwrap(api.post("/sfa/visits", visit)),
    onSuccess: () => { invalidate(); setOpenVisit(false); setVisit({ purpose: "KANVASING" }); setError(""); },
    onError: (e) => setError(apiError(e)),
  });

  return (
    <div>
      <PageHeader title="SFA & Salesman" subtitle="Target & realisasi · komisi · kunjungan lapangan"
        action={tab === "salesman" ? <Button onClick={() => { setError(""); setOpenSm(true); }}>+ Salesman</Button> : tab === "kunjungan" ? <Button onClick={() => { setError(""); setOpenVisit(true); }}>+ Check-in</Button> : undefined} />

      <div className="flex gap-2 mb-4">
        <Button variant={tab === "kinerja" ? "primary" : "secondary"} onClick={() => setTab("kinerja")}>Kinerja</Button>
        <Button variant={tab === "salesman" ? "primary" : "secondary"} onClick={() => setTab("salesman")}>Salesman</Button>
        <Button variant={tab === "kunjungan" ? "primary" : "secondary"} onClick={() => setTab("kunjungan")}>Kunjungan</Button>
      </div>

      {tab === "kinerja" && (
        <Card>
          {perf.isLoading ? <div className="p-8 text-center text-slate-400">Memuat...</div> : !perf.data?.length ? <Empty /> : (
            <Table head={["Salesman", "Area", "Target", "Realisasi", "Pencapaian", "Komisi", "Kunjungan"]}>
              {perf.data.map((r) => (
                <tr key={r.salesmanId} className="hover:bg-slate-50">
                  <td className="px-4 py-3"><span className="font-medium">{r.name}</span><span className="text-slate-400 text-xs ml-2">{r.code}</span></td>
                  <td className="px-4 py-3 text-slate-500">{r.area ?? "-"}</td>
                  <td className="px-4 py-3">{fmtIDR(r.target)}</td>
                  <td className="px-4 py-3 font-medium">{fmtIDR(r.realisasi)}</td>
                  <td className="px-4 py-3"><Bar pct={r.achievement * 100} /></td>
                  <td className="px-4 py-3 text-green-700 font-medium">{fmtIDR(r.commission)}</td>
                  <td className="px-4 py-3 text-center">{r.visitCount}</td>
                </tr>
              ))}
            </Table>
          )}
          <div className="px-4 py-2 text-xs text-slate-400">Periode {PERIOD} · komisi = realisasi × rate salesman</div>
        </Card>
      )}

      {tab === "salesman" && (
        <Card>
          {salesmen.isLoading ? <div className="p-8 text-center text-slate-400">Memuat...</div> : !salesmen.data?.length ? <Empty /> : (
            <Table head={["Kode", "Nama", "Area", "Telepon", "Komisi", ""]}>
              {salesmen.data.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-medium">{s.code}</td>
                  <td className="px-4 py-3">{s.name}</td>
                  <td className="px-4 py-3 text-slate-500">{s.area ?? "-"}</td>
                  <td className="px-4 py-3 text-slate-500">{s.phone ?? "-"}</td>
                  <td className="px-4 py-3">{(Number(s.commissionRate) * 100).toFixed(1)}%</td>
                  <td className="px-4 py-3 text-right"><Button variant="ghost" onClick={() => { setOpenTarget(s); setTargetAmount(""); }}>Set Target</Button></td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
      )}

      {tab === "kunjungan" && (
        <Card>
          {visits.isLoading ? <div className="p-8 text-center text-slate-400">Memuat...</div> : !visits.data?.length ? <Empty msg="Belum ada kunjungan" /> : (
            <Table head={["Waktu", "Salesman", "Pelanggan", "Tujuan", "Hasil"]}>
              {visits.data.map((v) => (
                <tr key={v.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 text-slate-500">{new Date(v.checkInAt).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}</td>
                  <td className="px-4 py-3">{v.salesman.name}</td>
                  <td className="px-4 py-3">{v.customerName ?? "-"}</td>
                  <td className="px-4 py-3"><span className="px-2 py-0.5 rounded-full text-xs bg-blue-100 text-blue-700">{PURPOSE[v.purpose] ?? v.purpose}</span></td>
                  <td className="px-4 py-3 text-slate-500">{v.result ?? "-"}</td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
      )}

      {openSm && (
        <Modal title="Salesman Baru" onClose={() => setOpenSm(false)}>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Kode *"><Input value={smForm.code ?? ""} onChange={(e) => setSmForm({ ...smForm, code: e.target.value })} placeholder="SLS-003" /></Field>
              <Field label="Nama *"><Input value={smForm.name ?? ""} onChange={(e) => setSmForm({ ...smForm, name: e.target.value })} /></Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Area"><Input value={smForm.area ?? ""} onChange={(e) => setSmForm({ ...smForm, area: e.target.value })} /></Field>
              <Field label="Telepon"><Input value={smForm.phone ?? ""} onChange={(e) => setSmForm({ ...smForm, phone: e.target.value })} /></Field>
            </div>
            <Field label="Komisi (%)"><Input type="number" value={smForm.commissionRate} onChange={(e) => setSmForm({ ...smForm, commissionRate: e.target.value })} /></Field>
            {error && <div className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</div>}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setOpenSm(false)}>Batal</Button>
              <Button disabled={createSm.isPending || !smForm.code || !smForm.name} onClick={() => createSm.mutate()}>Simpan</Button>
            </div>
          </div>
        </Modal>
      )}

      {openTarget && (
        <Modal title={`Set Target ${PERIOD} — ${openTarget.name}`} onClose={() => setOpenTarget(null)}>
          <div className="space-y-3">
            <Field label="Target Penjualan (Rp)"><Input type="number" value={targetAmount} onChange={(e) => setTargetAmount(e.target.value)} /></Field>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setOpenTarget(null)}>Batal</Button>
              <Button disabled={setTarget.isPending || !targetAmount} onClick={() => setTarget.mutate()}>Simpan</Button>
            </div>
          </div>
        </Modal>
      )}

      {openVisit && (
        <Modal title="Check-in Kunjungan" onClose={() => setOpenVisit(false)}>
          <div className="space-y-3">
            <Field label="Salesman *">
              <Select value={visit.salesmanId ?? ""} onChange={(e) => setVisit({ ...visit, salesmanId: e.target.value })}>
                <option value="">— pilih —</option>
                {smOptions.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </Select>
            </Field>
            <Field label="Pelanggan / Lokasi"><Input value={visit.customerName ?? ""} onChange={(e) => setVisit({ ...visit, customerName: e.target.value })} /></Field>
            <Field label="Tujuan">
              <Select value={visit.purpose} onChange={(e) => setVisit({ ...visit, purpose: e.target.value })}>
                {Object.entries(PURPOSE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </Field>
            <Field label="Hasil"><Input value={visit.result ?? ""} onChange={(e) => setVisit({ ...visit, result: e.target.value })} placeholder="cth: order 50 pcs / tidak di tempat" /></Field>
            {error && <div className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</div>}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setOpenVisit(false)}>Batal</Button>
              <Button disabled={checkIn.isPending || !visit.salesmanId} onClick={() => checkIn.mutate()}>Check-in</Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
