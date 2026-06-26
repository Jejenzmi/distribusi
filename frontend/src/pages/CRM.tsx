import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap, apiError } from "../lib/api";
import { Button, Card, Empty, Field, Input, Modal, PageHeader, Select, Table, fmtIDR } from "../components/ui";

interface Lead {
  id: string;
  name: string;
  company?: string;
  phone?: string;
  source?: string;
  stage: string;
  estimatedValue: string;
  note?: string;
  convertedCustomerId?: string;
}
interface PipelineStage { stage: string; count: number; value: number }
interface Loyalty {
  id: string;
  customerId: string;
  points: number;
  lifetimePoints: number;
  tier: string;
  customer: { name: string; code: string };
}

const STAGE: Record<string, { label: string; cls: string }> = {
  NEW: { label: "Baru", cls: "bg-slate-100 text-slate-600" },
  QUALIFIED: { label: "Terkualifikasi", cls: "bg-blue-100 text-blue-700" },
  WON: { label: "Menang", cls: "bg-green-100 text-green-700" },
  LOST: { label: "Kalah", cls: "bg-red-100 text-red-600" },
};
const TIER: Record<string, string> = {
  BRONZE: "bg-amber-100 text-amber-800",
  SILVER: "bg-slate-200 text-slate-700",
  GOLD: "bg-yellow-100 text-yellow-700",
};

export default function CRM() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<"pipeline" | "loyalty">("pipeline");
  const [openLead, setOpenLead] = useState(false);
  const [form, setForm] = useState<any>({ estimatedValue: 0 });
  const [error, setError] = useState("");

  const leads = useQuery({ queryKey: ["leads"], queryFn: () => unwrap<Lead[]>(api.get("/crm/leads")) });
  const pipeline = useQuery({ queryKey: ["pipeline"], queryFn: () => unwrap<PipelineStage[]>(api.get("/crm/pipeline")) });
  const loyalty = useQuery({ queryKey: ["loyalty-list"], queryFn: () => unwrap<Loyalty[]>(api.get("/crm/loyalty")), enabled: tab === "loyalty" });

  const invalidate = () => ["leads", "pipeline", "loyalty-list", "customers"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));

  const createLead = useMutation({
    mutationFn: () => unwrap(api.post("/crm/leads", form)),
    onSuccess: () => { invalidate(); setOpenLead(false); setForm({ estimatedValue: 0 }); setError(""); },
    onError: (e) => setError(apiError(e)),
  });
  const setStage = useMutation({
    mutationFn: ({ id, stage }: { id: string; stage: string }) => unwrap(api.put(`/crm/leads/${id}`, { stage })),
    onSuccess: invalidate,
    onError: (e) => alert(apiError(e)),
  });
  const convert = useMutation({
    mutationFn: (id: string) => unwrap(api.post(`/crm/leads/${id}/convert`, { creditLimit: Number(prompt("Limit kredit pelanggan baru (Rp):", "10000000") ?? 0) })),
    onSuccess: (c: any) => { invalidate(); alert(`Lead dikonversi → pelanggan ${c.code} ${c.name}`); },
    onError: (e) => alert(apiError(e)),
  });
  const redeem = useMutation({
    mutationFn: ({ customerId, points }: { customerId: string; points: number }) => unwrap(api.post(`/crm/loyalty/${customerId}/redeem`, { points, note: "Redeem manual" })),
    onSuccess: invalidate,
    onError: (e) => alert(apiError(e)),
  });

  return (
    <div>
      <PageHeader title="CRM & Loyalty" subtitle="Pipeline prospek & program poin pelanggan"
        action={tab === "pipeline" ? <Button onClick={() => { setError(""); setOpenLead(true); }}>+ Lead</Button> : undefined} />

      <div className="flex gap-2 mb-4">
        <Button variant={tab === "pipeline" ? "primary" : "secondary"} onClick={() => setTab("pipeline")}>Pipeline (Leads)</Button>
        <Button variant={tab === "loyalty" ? "primary" : "secondary"} onClick={() => setTab("loyalty")}>Loyalty</Button>
      </div>

      {tab === "pipeline" && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
            {pipeline.data?.map((s) => (
              <Card key={s.stage} className="p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-500">{STAGE[s.stage]?.label ?? s.stage}</span>
                  <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${STAGE[s.stage]?.cls}`}>{s.count}</span>
                </div>
                <div className="text-lg font-bold mt-1 text-slate-700">{fmtIDR(s.value)}</div>
              </Card>
            ))}
          </div>

          <Card>
            {leads.isLoading ? <div className="p-8 text-center text-slate-400">Memuat...</div> : !leads.data?.length ? <Empty /> : (
              <Table head={["Nama / Perusahaan", "Sumber", "Estimasi Nilai", "Tahap", "Aksi"]}>
                {leads.data.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3"><span className="font-medium">{l.company ?? l.name}</span><span className="text-slate-400 text-xs ml-2">{l.name}</span></td>
                    <td className="px-4 py-3 text-slate-500">{l.source ?? "-"}</td>
                    <td className="px-4 py-3">{fmtIDR(l.estimatedValue)}</td>
                    <td className="px-4 py-3">
                      {l.convertedCustomerId ? (
                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${STAGE.WON.cls}`}>Menang</span>
                      ) : (
                        <Select className="w-36 text-xs" value={l.stage} onChange={(e) => setStage.mutate({ id: l.id, stage: e.target.value })}>
                          {Object.entries(STAGE).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                        </Select>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {!l.convertedCustomerId && <Button variant="ghost" onClick={() => convert.mutate(l.id)}>Konversi → Pelanggan</Button>}
                    </td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>
        </>
      )}

      {tab === "loyalty" && (
        <Card>
          {loyalty.isLoading ? <div className="p-8 text-center text-slate-400">Memuat...</div> : !loyalty.data?.length ? <Empty msg="Belum ada akun loyalty (poin bertambah otomatis saat penjualan dikonfirmasi)" /> : (
            <Table head={["Pelanggan", "Poin Saldo", "Total Seumur Hidup", "Tier", ""]}>
              {loyalty.data.map((a) => (
                <tr key={a.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3"><span className="font-medium">{a.customer.name}</span><span className="text-slate-400 text-xs ml-2">{a.customer.code}</span></td>
                  <td className="px-4 py-3 font-medium">{a.points.toLocaleString("id-ID")}</td>
                  <td className="px-4 py-3 text-slate-500">{a.lifetimePoints.toLocaleString("id-ID")}</td>
                  <td className="px-4 py-3"><span className={`px-2 py-0.5 rounded-full text-xs font-medium ${TIER[a.tier]}`}>{a.tier}</span></td>
                  <td className="px-4 py-3 text-right">
                    {a.points > 0 && <Button variant="ghost" onClick={() => {
                      const p = Number(prompt(`Tukar berapa poin? (saldo ${a.points})`, "0") ?? 0);
                      if (p > 0) redeem.mutate({ customerId: a.customerId, points: p });
                    }}>Redeem</Button>}
                  </td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
      )}

      {openLead && (
        <Modal title="Lead Baru" onClose={() => setOpenLead(false)}>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Nama Kontak *"><Input value={form.name ?? ""} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
              <Field label="Perusahaan"><Input value={form.company ?? ""} onChange={(e) => setForm({ ...form, company: e.target.value })} /></Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Telepon"><Input value={form.phone ?? ""} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
              <Field label="Sumber"><Input value={form.source ?? ""} onChange={(e) => setForm({ ...form, source: e.target.value })} placeholder="referral / web / kanvasing" /></Field>
            </div>
            <Field label="Estimasi Nilai"><Input type="number" value={form.estimatedValue} onChange={(e) => setForm({ ...form, estimatedValue: e.target.value })} /></Field>
            <Field label="Catatan"><Input value={form.note ?? ""} onChange={(e) => setForm({ ...form, note: e.target.value })} /></Field>
            {error && <div className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</div>}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setOpenLead(false)}>Batal</Button>
              <Button disabled={createLead.isPending || !form.name} onClick={() => createLead.mutate()}>Simpan</Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
