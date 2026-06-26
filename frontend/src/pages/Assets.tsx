import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap, apiError } from "../lib/api";
import { Button, Card, Empty, Field, Input, Modal, PageHeader, Table, fmtIDR, fmtDate } from "../components/ui";

interface Asset {
  id: string;
  code: string;
  name: string;
  category?: string;
  acquisitionDate: string;
  acquisitionCost: string;
  salvageValue: string;
  usefulLifeMonths: number;
  accumulatedDepreciation: string;
  bookValue: number;
  status: string;
  lastDepreciationPeriod?: string;
}
interface Dep { id: string; period: string; amount: string; bookValueAfter: string }
interface Maint { id: string; scheduledDate: string; description: string; status: string; cost: string; doneDate?: string }
interface AssetDetail extends Asset { depreciations: Dep[]; maintenances: Maint[] }

function Stat({ label, value, color = "text-slate-700" }: { label: string; value: string; color?: string }) {
  return <Card className="p-4"><div className="text-xs text-slate-500">{label}</div><div className={`text-xl font-bold mt-1 ${color}`}>{value}</div></Card>;
}

export default function Assets() {
  const qc = useQueryClient();
  const [period, setPeriod] = useState("2026-06");
  const [openCreate, setOpenCreate] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [maintFor, setMaintFor] = useState(false);
  const [form, setForm] = useState<any>({ usefulLifeMonths: 60, salvageValue: 0, postAcquisition: true });
  const [maint, setMaint] = useState({ scheduledDate: "", description: "" });
  const [error, setError] = useState("");

  const assets = useQuery({ queryKey: ["assets"], queryFn: () => unwrap<Asset[]>(api.get("/assets")) });
  const detail = useQuery({ queryKey: ["asset", detailId], queryFn: () => unwrap<AssetDetail>(api.get(`/assets/${detailId}`)), enabled: !!detailId });

  const invalidate = () => ["assets", "asset", "ledger", "journals"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));

  const depreciate = useMutation({
    mutationFn: () => unwrap<{ processed: number; totalDepreciation: number }>(api.post("/assets/depreciate", { period })),
    onSuccess: (d) => { invalidate(); alert(`Depresiasi s/d ${period}: ${d.processed} aset, total ${fmtIDR(d.totalDepreciation)}`); },
    onError: (e) => alert(apiError(e)),
  });
  const create = useMutation({
    mutationFn: () => unwrap(api.post("/assets", form)),
    onSuccess: () => { invalidate(); setOpenCreate(false); setForm({ usefulLifeMonths: 60, salvageValue: 0, postAcquisition: true }); setError(""); },
    onError: (e) => setError(apiError(e)),
  });
  const dispose = useMutation({
    mutationFn: (id: string) => unwrap(api.post(`/assets/${id}/dispose`, { proceeds: Number(prompt("Hasil penjualan aset (Rp), 0 jika dibuang:", "0") ?? 0) })),
    onSuccess: invalidate,
    onError: (e) => alert(apiError(e)),
  });
  const addMaint = useMutation({
    mutationFn: () => unwrap(api.post(`/assets/${detailId}/maintenance`, maint)),
    onSuccess: () => { invalidate(); setMaintFor(false); setMaint({ scheduledDate: "", description: "" }); },
    onError: (e) => alert(apiError(e)),
  });
  const completeMaint = useMutation({
    mutationFn: (mid: string) => unwrap(api.post(`/assets/maintenance/${mid}/complete`, { cost: Number(prompt("Biaya perawatan (Rp):", "0") ?? 0) })),
    onSuccess: invalidate,
    onError: (e) => alert(apiError(e)),
  });

  const totalCost = assets.data?.reduce((s, a) => s + Number(a.acquisitionCost), 0) ?? 0;
  const totalBook = assets.data?.reduce((s, a) => s + a.bookValue, 0) ?? 0;
  const totalAccum = assets.data?.reduce((s, a) => s + Number(a.accumulatedDepreciation), 0) ?? 0;

  return (
    <div>
      <PageHeader title="Manajemen Aset" subtitle="Aset tetap · penyusutan garis lurus otomatis → jurnal · jadwal perawatan"
        action={<Button onClick={() => { setError(""); setOpenCreate(true); }}>+ Aset</Button>} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
        <Stat label="Total Perolehan" value={fmtIDR(totalCost)} />
        <Stat label="Akumulasi Penyusutan" value={fmtIDR(totalAccum)} color="text-amber-600" />
        <Stat label="Nilai Buku" value={fmtIDR(totalBook)} color="text-blue-700" />
        <Card className="p-4">
          <div className="text-xs text-slate-500 mb-1">Jalankan Penyusutan s/d</div>
          <div className="flex gap-2">
            <Input value={period} onChange={(e) => setPeriod(e.target.value)} placeholder="2026-06" className="w-28" />
            <Button onClick={() => depreciate.mutate()} disabled={depreciate.isPending}>Proses</Button>
          </div>
        </Card>
      </div>

      <Card>
        {assets.isLoading ? <div className="p-8 text-center text-slate-400">Memuat...</div> : !assets.data?.length ? <Empty /> : (
          <Table head={["Kode", "Nama", "Kategori", "Perolehan", "Akum. Penyusutan", "Nilai Buku", "Status", ""]}>
            {assets.data.map((a) => (
              <tr key={a.id} className="hover:bg-slate-50">
                <td className="px-4 py-3 font-medium">{a.code}</td>
                <td className="px-4 py-3">{a.name}</td>
                <td className="px-4 py-3 text-slate-500">{a.category ?? "-"}</td>
                <td className="px-4 py-3">{fmtIDR(a.acquisitionCost)}</td>
                <td className="px-4 py-3 text-amber-600">{fmtIDR(a.accumulatedDepreciation)}</td>
                <td className="px-4 py-3 font-medium">{fmtIDR(a.bookValue)}</td>
                <td className="px-4 py-3"><span className={`px-2 py-0.5 rounded-full text-xs font-medium ${a.status === "ACTIVE" ? "bg-green-100 text-green-700" : "bg-slate-100 text-slate-500"}`}>{a.status === "ACTIVE" ? "Aktif" : "Dilepas"}</span></td>
                <td className="px-4 py-3 text-right"><Button variant="ghost" onClick={() => setDetailId(a.id)}>Detail</Button></td>
              </tr>
            ))}
          </Table>
        )}
      </Card>

      {/* Create */}
      {openCreate && (
        <Modal title="Aset Baru" onClose={() => setOpenCreate(false)}>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Kode *"><Input value={form.code ?? ""} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="AST-004" /></Field>
              <Field label="Kategori"><Input value={form.category ?? ""} onChange={(e) => setForm({ ...form, category: e.target.value })} /></Field>
            </div>
            <Field label="Nama Aset *"><Input value={form.name ?? ""} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Tgl Perolehan *"><Input type="date" value={form.acquisitionDate ?? ""} onChange={(e) => setForm({ ...form, acquisitionDate: e.target.value })} /></Field>
              <Field label="Harga Perolehan *"><Input type="number" value={form.acquisitionCost ?? ""} onChange={(e) => setForm({ ...form, acquisitionCost: e.target.value })} /></Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Nilai Residu"><Input type="number" value={form.salvageValue} onChange={(e) => setForm({ ...form, salvageValue: e.target.value })} /></Field>
              <Field label="Masa Manfaat (bulan) *"><Input type="number" value={form.usefulLifeMonths} onChange={(e) => setForm({ ...form, usefulLifeMonths: e.target.value })} /></Field>
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-600">
              <input type="checkbox" checked={form.postAcquisition} onChange={(e) => setForm({ ...form, postAcquisition: e.target.checked })} /> Posting jurnal akuisisi (Dr Aset Tetap, Cr Kas)
            </label>
            {error && <div className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</div>}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setOpenCreate(false)}>Batal</Button>
              <Button disabled={create.isPending || !form.code || !form.name || !form.acquisitionDate || !form.acquisitionCost} onClick={() => create.mutate()}>Simpan</Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Detail */}
      {detailId && detail.data && (
        <Modal title={`${detail.data.code} — ${detail.data.name}`} onClose={() => { setDetailId(null); setMaintFor(false); }}>
          <div className="space-y-4">
            <div className="bg-slate-50 rounded-lg p-3 text-sm grid grid-cols-2 gap-x-4 gap-y-1">
              <span className="text-slate-500">Perolehan</span><span className="text-right">{fmtIDR(detail.data.acquisitionCost)} · {fmtDate(detail.data.acquisitionDate)}</span>
              <span className="text-slate-500">Masa Manfaat</span><span className="text-right">{detail.data.usefulLifeMonths} bulan</span>
              <span className="text-slate-500">Akumulasi Penyusutan</span><span className="text-right text-amber-600">{fmtIDR(detail.data.accumulatedDepreciation)}</span>
              <span className="text-slate-500 font-semibold">Nilai Buku</span><span className="text-right font-semibold">{fmtIDR(detail.data.bookValue)}</span>
            </div>

            <div>
              <div className="text-xs font-medium text-slate-600 mb-1">Jadwal Penyusutan ({detail.data.depreciations.length} entri)</div>
              <div className="max-h-32 overflow-y-auto text-sm">
                {detail.data.depreciations.length === 0 ? <p className="text-slate-400">Belum disusutkan</p> : detail.data.depreciations.map((d) => (
                  <div key={d.id} className="flex justify-between border-b border-slate-50 py-0.5">
                    <span className="text-slate-600">{d.period}</span>
                    <span>{fmtIDR(d.amount)} <span className="text-slate-400">→ buku {fmtIDR(d.bookValueAfter)}</span></span>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <div className="text-xs font-medium text-slate-600">Jadwal Perawatan</div>
                <button className="text-xs text-blue-600" onClick={() => setMaintFor(!maintFor)}>{maintFor ? "Tutup" : "+ Jadwalkan"}</button>
              </div>
              {maintFor && (
                <div className="flex gap-2 mb-2">
                  <Input type="date" value={maint.scheduledDate} onChange={(e) => setMaint({ ...maint, scheduledDate: e.target.value })} className="w-40" />
                  <Input value={maint.description} onChange={(e) => setMaint({ ...maint, description: e.target.value })} placeholder="cth: servis rutin" />
                  <Button onClick={() => addMaint.mutate()} disabled={!maint.scheduledDate || !maint.description}>OK</Button>
                </div>
              )}
              {detail.data.maintenances.length === 0 ? <p className="text-slate-400 text-sm">Belum ada jadwal</p> : detail.data.maintenances.map((m) => (
                <div key={m.id} className="flex justify-between items-center border-b border-slate-50 py-1 text-sm">
                  <span className="text-slate-600">{fmtDate(m.scheduledDate)} — {m.description}</span>
                  {m.status === "SCHEDULED"
                    ? <button className="text-xs text-green-600" onClick={() => completeMaint.mutate(m.id)}>Selesaikan</button>
                    : <span className="text-xs text-slate-400">Selesai {m.cost && Number(m.cost) > 0 ? fmtIDR(m.cost) : ""}</span>}
                </div>
              ))}
            </div>

            {detail.data.status === "ACTIVE" && (
              <div className="flex justify-end border-t border-slate-100 pt-3">
                <Button variant="danger" onClick={() => { dispose.mutate(detail.data!.id); setDetailId(null); }}>Lepas / Jual Aset</Button>
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
