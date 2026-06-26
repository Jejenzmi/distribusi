import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap, apiError } from "../../lib/api";
import { Button, Card, Empty, Field, Input, Modal, PageHeader, Table, Badge, fmtIDR, fmtDate } from "../../components/ui";

interface Invoice { id: string; number: string; total: string; paidAmount: string; creditedAmount: string; status: string; dueDate?: string; customer: { name: string } }
interface Bill { id: string; number: string; total: string; paidAmount: string; status: string; dueDate?: string; vendor: { name: string } }

export default function Receivables() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<"ar" | "ap">("ar");
  const [pay, setPay] = useState<Invoice | null>(null);
  const [amount, setAmount] = useState("");
  const [error, setError] = useState("");

  const invoices = useQuery({ queryKey: ["invoices"], queryFn: () => unwrap<Invoice[]>(api.get("/finance/invoices")) });
  const bills = useQuery({ queryKey: ["bills"], queryFn: () => unwrap<Bill[]>(api.get("/finance/bills")), enabled: tab === "ap" });

  const doPay = useMutation({
    mutationFn: () => unwrap(api.post(`/finance/invoices/${pay!.id}/pay`, { amount: Number(amount) })),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["invoices"] }); qc.invalidateQueries({ queryKey: ["dashboard"] }); setPay(null); setAmount(""); setError(""); },
    onError: (e) => setError(apiError(e)),
  });

  return (
    <div>
      <PageHeader title="Piutang & Hutang" subtitle="AR (faktur pelanggan) & AP (tagihan vendor)" />
      <div className="flex gap-2 mb-4">
        <Button variant={tab === "ar" ? "primary" : "secondary"} onClick={() => setTab("ar")}>Piutang (AR)</Button>
        <Button variant={tab === "ap" ? "primary" : "secondary"} onClick={() => setTab("ap")}>Hutang (AP)</Button>
      </div>

      {tab === "ar" && (
        <Card>
          {invoices.isLoading ? <div className="p-8 text-center text-slate-400">Memuat...</div> : !invoices.data?.length ? <Empty /> : (
            <Table head={["Faktur", "Pelanggan", "Jatuh Tempo", "Total", "Terbayar", "Nota Kredit", "Sisa", "Status", ""]}>
              {invoices.data.map((inv) => {
                const sisa = Number(inv.total) - Number(inv.paidAmount) - Number(inv.creditedAmount ?? 0);
                return (
                  <tr key={inv.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium">{inv.number}</td>
                    <td className="px-4 py-3">{inv.customer.name}</td>
                    <td className="px-4 py-3 text-slate-500">{inv.dueDate ? fmtDate(inv.dueDate) : "-"}</td>
                    <td className="px-4 py-3">{fmtIDR(inv.total)}</td>
                    <td className="px-4 py-3 text-slate-500">{fmtIDR(inv.paidAmount)}</td>
                    <td className="px-4 py-3 text-slate-500">{fmtIDR(inv.creditedAmount ?? 0)}</td>
                    <td className="px-4 py-3 font-medium">{fmtIDR(sisa)}</td>
                    <td className="px-4 py-3"><Badge value={inv.status} /></td>
                    <td className="px-4 py-3 text-right">
                      {inv.status !== "PAID" && <Button variant="ghost" onClick={() => { setPay(inv); setAmount(String(sisa)); setError(""); }}>Bayar</Button>}
                    </td>
                  </tr>
                );
              })}
            </Table>
          )}
        </Card>
      )}

      {tab === "ap" && (
        <Card>
          {bills.isLoading ? <div className="p-8 text-center text-slate-400">Memuat...</div> : !bills.data?.length ? <Empty /> : (
            <Table head={["Tagihan", "Vendor", "Jatuh Tempo", "Total", "Terbayar", "Sisa", "Status"]}>
              {bills.data.map((b) => (
                <tr key={b.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-medium">{b.number}</td>
                  <td className="px-4 py-3">{b.vendor.name}</td>
                  <td className="px-4 py-3 text-slate-500">{b.dueDate ? fmtDate(b.dueDate) : "-"}</td>
                  <td className="px-4 py-3">{fmtIDR(b.total)}</td>
                  <td className="px-4 py-3 text-slate-500">{fmtIDR(b.paidAmount)}</td>
                  <td className="px-4 py-3 font-medium">{fmtIDR(Number(b.total) - Number(b.paidAmount))}</td>
                  <td className="px-4 py-3"><Badge value={b.status} /></td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
      )}

      {pay && (
        <Modal title={`Bayar Faktur ${pay.number}`} onClose={() => setPay(null)}>
          <div className="space-y-3">
            <p className="text-sm text-slate-500">Sisa tagihan: <b>{fmtIDR(Number(pay.total) - Number(pay.paidAmount) - Number(pay.creditedAmount ?? 0))}</b></p>
            <Field label="Jumlah Bayar"><Input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
            {error && <div className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</div>}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setPay(null)}>Batal</Button>
              <Button disabled={doPay.isPending || !amount} onClick={() => doPay.mutate()}>Bayar</Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
