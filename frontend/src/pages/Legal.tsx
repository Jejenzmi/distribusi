import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap, apiError } from "../lib/api";
import { Button, Card, Empty, Field, Input, Modal, PageHeader, Select, Table, fmtDate } from "../components/ui";

interface Doc {
  id: string;
  title: string;
  docType: string;
  entity: string;
  number?: string;
  issuer?: string;
  expiryDate: string;
  daysToExpiry: number;
  ewsLevel: string;
  note?: string;
}

const TYPE: Record<string, string> = {
  IZIN_USAHA: "Izin Usaha",
  KONTRAK_MITRA: "Kontrak Mitra",
  SERTIFIKAT: "Sertifikat",
  LEGALITAS: "Legalitas",
  LAINNYA: "Lainnya",
};
const EWS: Record<string, { label: string; cls: string }> = {
  EXPIRED: { label: "Kadaluarsa", cls: "bg-red-200 text-red-800" },
  CRITICAL: { label: "Kritis (≤7 hari)", cls: "bg-red-100 text-red-700" },
  WARNING: { label: "Peringatan (≤30 hari)", cls: "bg-amber-100 text-amber-700" },
  NOTICE: { label: "Perhatian (≤90 hari)", cls: "bg-blue-100 text-blue-700" },
  OK: { label: "Aman", cls: "bg-green-100 text-green-700" },
};

function Stat({ label, value, color }: { label: string; value: number; color: string }) {
  return <Card className="p-4"><div className="text-xs text-slate-500">{label}</div><div className={`text-2xl font-bold mt-1 ${color}`}>{value}</div></Card>;
}

export default function Legal() {
  const qc = useQueryClient();
  const [openCreate, setOpenCreate] = useState(false);
  const [renewFor, setRenewFor] = useState<Doc | null>(null);
  const [form, setForm] = useState<any>({ docType: "IZIN_USAHA" });
  const [newDate, setNewDate] = useState("");
  const [error, setError] = useState("");

  const docs = useQuery({ queryKey: ["legal-docs"], queryFn: () => unwrap<Doc[]>(api.get("/legal/documents")) });
  const ews = useQuery({
    queryKey: ["legal-ews"],
    queryFn: async () => {
      const res = await api.get("/legal/ews");
      return res.data.meta as { expired: number; critical: number; warning: number; notice: number; total: number };
    },
  });

  const invalidate = () => ["legal-docs", "legal-ews"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));

  const create = useMutation({
    mutationFn: () => unwrap(api.post("/legal/documents", form)),
    onSuccess: () => { invalidate(); setOpenCreate(false); setForm({ docType: "IZIN_USAHA" }); setError(""); },
    onError: (e) => setError(apiError(e)),
  });
  const renew = useMutation({
    mutationFn: () => unwrap(api.post(`/legal/documents/${renewFor!.id}/renew`, { expiryDate: newDate })),
    onSuccess: () => { invalidate(); setRenewFor(null); setNewDate(""); setError(""); },
    onError: (e) => setError(apiError(e)),
  });

  return (
    <div>
      <PageHeader title="Legal & Kemitraan" subtitle="Repositori dokumen legal · Early Warning System masa berlaku"
        action={<Button onClick={() => { setError(""); setOpenCreate(true); }}>+ Dokumen</Button>} />

      {ews.data && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
          <Stat label="Kadaluarsa" value={ews.data.expired} color="text-red-700" />
          <Stat label="Kritis (≤7 hari)" value={ews.data.critical} color="text-red-600" />
          <Stat label="Peringatan (≤30 hari)" value={ews.data.warning} color="text-amber-600" />
          <Stat label="Perhatian (≤90 hari)" value={ews.data.notice} color="text-blue-600" />
        </div>
      )}

      <Card>
        {docs.isLoading ? <div className="p-8 text-center text-slate-400">Memuat...</div> : !docs.data?.length ? <Empty /> : (
          <Table head={["Dokumen", "Jenis", "Entitas", "Masa Berlaku", "Status EWS", ""]}>
            {docs.data.map((d) => (
              <tr key={d.id} className="hover:bg-slate-50">
                <td className="px-4 py-3"><span className="font-medium">{d.title}</span>{d.number && <span className="text-slate-400 text-xs ml-2">{d.number}</span>}</td>
                <td className="px-4 py-3 text-slate-500">{TYPE[d.docType] ?? d.docType}</td>
                <td className="px-4 py-3">{d.entity}</td>
                <td className="px-4 py-3">
                  {fmtDate(d.expiryDate)}
                  <span className={`ml-2 text-xs ${d.daysToExpiry < 0 ? "text-red-600" : "text-slate-400"}`}>
                    {d.daysToExpiry < 0 ? `lewat ${-d.daysToExpiry} hr` : `${d.daysToExpiry} hr lagi`}
                  </span>
                </td>
                <td className="px-4 py-3"><span className={`px-2 py-0.5 rounded-full text-xs font-medium ${EWS[d.ewsLevel]?.cls}`}>{EWS[d.ewsLevel]?.label}</span></td>
                <td className="px-4 py-3 text-right"><Button variant="ghost" onClick={() => { setRenewFor(d); setNewDate(""); setError(""); }}>Perpanjang</Button></td>
              </tr>
            ))}
          </Table>
        )}
      </Card>

      {openCreate && (
        <Modal title="Dokumen Legal Baru" onClose={() => setOpenCreate(false)}>
          <div className="space-y-3">
            <Field label="Judul Dokumen *"><Input value={form.title ?? ""} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Jenis *">
                <Select value={form.docType} onChange={(e) => setForm({ ...form, docType: e.target.value })}>
                  {Object.entries(TYPE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </Select>
              </Field>
              <Field label="Nomor Dokumen"><Input value={form.number ?? ""} onChange={(e) => setForm({ ...form, number: e.target.value })} /></Field>
            </div>
            <Field label="Entitas (mitra/cabang/outlet) *"><Input value={form.entity ?? ""} onChange={(e) => setForm({ ...form, entity: e.target.value })} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Tgl Terbit"><Input type="date" value={form.issuedDate ?? ""} onChange={(e) => setForm({ ...form, issuedDate: e.target.value })} /></Field>
              <Field label="Tgl Kadaluarsa *"><Input type="date" value={form.expiryDate ?? ""} onChange={(e) => setForm({ ...form, expiryDate: e.target.value })} /></Field>
            </div>
            <Field label="Penerbit"><Input value={form.issuer ?? ""} onChange={(e) => setForm({ ...form, issuer: e.target.value })} /></Field>
            {error && <div className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</div>}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setOpenCreate(false)}>Batal</Button>
              <Button disabled={create.isPending || !form.title || !form.entity || !form.expiryDate} onClick={() => create.mutate()}>Simpan</Button>
            </div>
          </div>
        </Modal>
      )}

      {renewFor && (
        <Modal title={`Perpanjang — ${renewFor.title}`} onClose={() => setRenewFor(null)}>
          <div className="space-y-3">
            <p className="text-sm text-slate-500">Masa berlaku saat ini: <b>{fmtDate(renewFor.expiryDate)}</b></p>
            <Field label="Masa Berlaku Baru *"><Input type="date" value={newDate} onChange={(e) => setNewDate(e.target.value)} /></Field>
            {error && <div className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</div>}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setRenewFor(null)}>Batal</Button>
              <Button disabled={renew.isPending || !newDate} onClick={() => renew.mutate()}>Perpanjang</Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
