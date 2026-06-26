import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap, apiError } from "../lib/api";
import { useAuth } from "../store/auth";
import { Button, Card, Empty, Field, Input, Modal, PageHeader, Select, Table, fmtIDR, fmtDate } from "../components/ui";

interface TaxInv { id: string; nsfp: string; direction: string; partnerName: string; partnerNpwp: string; dpp: string; ppn: string; date: string }
interface PendingOut { id: string; number: string; customer: { name: string }; salesOrder: { taxAmount: string; subtotal: string } }
interface PendingIn { id: string; number: string; vendor: { name: string }; purchaseOrder: { taxAmount: string; subtotal: string } }
interface Summary { period: string; ppnKeluaran: number; ppnMasukan: number; kurangBayar: number; countOutput: number; countInput: number; dppKeluaran: number; dppMasukan: number }

const PERIOD = "2026-06";

export default function Tax() {
  const qc = useQueryClient();
  const token = useAuth((s) => s.accessToken);
  const [tab, setTab] = useState<"output" | "input" | "spt">("output");
  const [recordBill, setRecordBill] = useState<PendingIn | null>(null);
  const [vendorNsfp, setVendorNsfp] = useState("");
  const [error, setError] = useState("");

  const outputs = useQuery({ queryKey: ["tax", "output"], queryFn: () => unwrap<TaxInv[]>(api.get("/tax/invoices", { params: { direction: "OUTPUT" } })) });
  const inputs = useQuery({ queryKey: ["tax", "input"], queryFn: () => unwrap<TaxInv[]>(api.get("/tax/invoices", { params: { direction: "INPUT" } })), enabled: tab === "input" });
  const pendingOut = useQuery({ queryKey: ["tax", "pending-out"], queryFn: () => unwrap<PendingOut[]>(api.get("/tax/pending-output")) });
  const pendingIn = useQuery({ queryKey: ["tax", "pending-in"], queryFn: () => unwrap<PendingIn[]>(api.get("/tax/pending-input")), enabled: tab === "input" });
  const summary = useQuery({ queryKey: ["tax", "summary", PERIOD], queryFn: () => unwrap<Summary>(api.get("/tax/summary", { params: { period: PERIOD } })), enabled: tab === "spt" });

  const issue = useMutation({
    mutationFn: (invoiceId: string) => unwrap(api.post("/tax/issue-output", { invoiceId })),
    onSuccess: () => ["output", "pending-out", "summary"].forEach((k) => qc.invalidateQueries({ queryKey: ["tax", k] })),
    onError: (e) => alert(apiError(e)),
  });
  const record = useMutation({
    mutationFn: () => unwrap(api.post("/tax/record-input", { billId: recordBill!.id, nsfp: vendorNsfp })),
    onSuccess: () => { ["input", "pending-in", "summary"].forEach((k) => qc.invalidateQueries({ queryKey: ["tax", k] })); setRecordBill(null); setVendorNsfp(""); setError(""); },
    onError: (e) => setError(apiError(e)),
  });

  async function downloadXml() {
    const res = await fetch(`/api/tax/coretax.xml?period=${PERIOD}`, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) {
      const msg = (await res.json().catch(() => ({} as any)))?.error ?? res.statusText;
      alert("Gagal: " + msg);
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `coretax-${PERIOD}.xml`; a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div>
      <PageHeader title="Pajak (e-Faktur / Coretax)" subtitle="PPN keluaran & masukan · NSFP · SPT Masa · Output XML Coretax DJP" />

      <div className="flex gap-2 mb-4">
        <Button variant={tab === "output" ? "primary" : "secondary"} onClick={() => setTab("output")}>Faktur Keluaran</Button>
        <Button variant={tab === "input" ? "primary" : "secondary"} onClick={() => setTab("input")}>Faktur Masukan</Button>
        <Button variant={tab === "spt" ? "primary" : "secondary"} onClick={() => setTab("spt")}>Rekap SPT Masa</Button>
      </div>

      {tab === "output" && (
        <div className="space-y-5">
          {!!pendingOut.data?.length && (
            <Card className="p-4">
              <h3 className="font-semibold text-slate-700 mb-2 text-sm">Faktur penjualan belum terbit e-Faktur</h3>
              <div className="space-y-2">
                {pendingOut.data.map((p) => (
                  <div key={p.id} className="flex items-center justify-between text-sm border-b border-slate-50 pb-2 last:border-0">
                    <span>{p.number} — {p.customer.name} <span className="text-slate-400">(PPN {fmtIDR(p.salesOrder.taxAmount)})</span></span>
                    <Button onClick={() => issue.mutate(p.id)} disabled={issue.isPending}>Terbitkan e-Faktur</Button>
                  </div>
                ))}
              </div>
            </Card>
          )}
          <Card>
            {outputs.isLoading ? <div className="p-8 text-center text-slate-400">Memuat...</div> : !outputs.data?.length ? <Empty msg="Belum ada faktur keluaran" /> : (
              <Table head={["NSFP", "Tanggal", "Pembeli", "NPWP", "DPP", "PPN"]}>
                {outputs.data.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium">{t.nsfp}</td>
                    <td className="px-4 py-3 text-slate-500">{fmtDate(t.date)}</td>
                    <td className="px-4 py-3">{t.partnerName}</td>
                    <td className="px-4 py-3 text-slate-500">{t.partnerNpwp}</td>
                    <td className="px-4 py-3">{fmtIDR(t.dpp)}</td>
                    <td className="px-4 py-3 font-medium">{fmtIDR(t.ppn)}</td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>
        </div>
      )}

      {tab === "input" && (
        <div className="space-y-5">
          {!!pendingIn.data?.length && (
            <Card className="p-4">
              <h3 className="font-semibold text-slate-700 mb-2 text-sm">Tagihan pembelian belum dicatat faktur masukan</h3>
              <div className="space-y-2">
                {pendingIn.data.map((p) => (
                  <div key={p.id} className="flex items-center justify-between text-sm border-b border-slate-50 pb-2 last:border-0">
                    <span>{p.number} — {p.vendor.name} <span className="text-slate-400">(PPN {fmtIDR(p.purchaseOrder.taxAmount)})</span></span>
                    <Button variant="secondary" onClick={() => { setRecordBill(p); setVendorNsfp(""); setError(""); }}>Catat NSFP Vendor</Button>
                  </div>
                ))}
              </div>
            </Card>
          )}
          <Card>
            {inputs.isLoading ? <div className="p-8 text-center text-slate-400">Memuat...</div> : !inputs.data?.length ? <Empty msg="Belum ada faktur masukan" /> : (
              <Table head={["NSFP", "Tanggal", "Penjual", "NPWP", "DPP", "PPN"]}>
                {inputs.data.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium">{t.nsfp}</td>
                    <td className="px-4 py-3 text-slate-500">{fmtDate(t.date)}</td>
                    <td className="px-4 py-3">{t.partnerName}</td>
                    <td className="px-4 py-3 text-slate-500">{t.partnerNpwp}</td>
                    <td className="px-4 py-3">{fmtIDR(t.dpp)}</td>
                    <td className="px-4 py-3 font-medium">{fmtIDR(t.ppn)}</td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>
        </div>
      )}

      {tab === "spt" && summary.data && (
        <Card className="p-6 max-w-xl">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-semibold text-slate-800">SPT Masa PPN — Periode {PERIOD}</h3>
            <Button onClick={downloadXml}>⬇ Download XML Coretax</Button>
          </div>
          <div className="space-y-2 text-sm">
            <Row label={`PPN Keluaran (${summary.data.countOutput} faktur)`} value={fmtIDR(summary.data.ppnKeluaran)} />
            <Row label={`PPN Masukan (${summary.data.countInput} faktur)`} value={fmtIDR(summary.data.ppnMasukan)} />
            <div className="border-t border-slate-200 pt-2 mt-2 flex justify-between font-bold text-base">
              <span>{summary.data.kurangBayar >= 0 ? "PPN Kurang Bayar (setor)" : "PPN Lebih Bayar (kompensasi)"}</span>
              <span className={summary.data.kurangBayar >= 0 ? "text-red-600" : "text-green-600"}>{fmtIDR(Math.abs(summary.data.kurangBayar))}</span>
            </div>
          </div>
          <p className="text-xs text-slate-400 mt-4">DPP Keluaran {fmtIDR(summary.data.dppKeluaran)} · DPP Masukan {fmtIDR(summary.data.dppMasukan)}. XML mengikuti skema Coretax TaxInvoiceBulk (faktur keluaran).</p>
        </Card>
      )}

      {recordBill && (
        <Modal title={`Catat Faktur Masukan — ${recordBill.number}`} onClose={() => setRecordBill(null)}>
          <div className="space-y-3">
            <p className="text-sm text-slate-500">Vendor: <b>{recordBill.vendor.name}</b> · PPN {fmtIDR(recordBill.purchaseOrder.taxAmount)}</p>
            <Field label="NSFP dari Vendor *"><Input value={vendorNsfp} onChange={(e) => setVendorNsfp(e.target.value)} placeholder="cth: 010.000-26.12345678" /></Field>
            {error && <div className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</div>}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setRecordBill(null)}>Batal</Button>
              <Button disabled={record.isPending || !vendorNsfp} onClick={() => record.mutate()}>Simpan</Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return <div className="flex justify-between"><span className="text-slate-500">{label}</span><span className="font-medium">{value}</span></div>;
}
