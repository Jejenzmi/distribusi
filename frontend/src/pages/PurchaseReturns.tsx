import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap, apiError } from "../lib/api";
import { Button, Card, Empty, Field, Input, Modal, PageHeader, Select, Table, fmtIDR, fmtDate } from "../components/ui";

interface PRet { id: string; number: string; status: string; total: string; reason?: string; createdAt: string; vendor: { name: string }; purchaseOrder: { number: string }; debitNote?: { number: string } | null }
const BADGE: Record<string, { label: string; cls: string }> = {
  DRAFT: { label: "Draft", cls: "bg-slate-100 text-slate-600" },
  APPROVED: { label: "Disetujui", cls: "bg-green-100 text-green-700" },
  REJECTED: { label: "Ditolak", cls: "bg-red-100 text-red-600" },
};

export default function PurchaseReturns() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [poId, setPoId] = useState("");
  const [reason, setReason] = useState("");
  const [withTax, setWithTax] = useState(true);
  const [qtys, setQtys] = useState<Record<string, number>>({});
  const [error, setError] = useState("");

  const list = useQuery({ queryKey: ["purchase-returns"], queryFn: () => unwrap<PRet[]>(api.get("/purchase-returns")) });
  const sources = useQuery({ queryKey: ["pr-source"], queryFn: () => unwrap<any[]>(api.get("/purchase-returns/source")) });
  const po = sources.data?.find((p) => p.id === poId);

  const invalidate = () => ["purchase-returns", "pr-source", "stock", "ledger", "bills"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
  const create = useMutation({
    mutationFn: () => {
      const items = (po?.items ?? []).filter((it: any) => (qtys[it.productId] ?? 0) > 0).map((it: any) => ({ productId: it.productId, qty: qtys[it.productId], price: Number(it.price) }));
      return unwrap(api.post("/purchase-returns", { purchaseOrderId: poId, reason, withTax, items }));
    },
    onSuccess: () => { invalidate(); setOpen(false); setPoId(""); setReason(""); setQtys({}); setError(""); },
    onError: (e) => setError(apiError(e)),
  });
  const act = useMutation({
    mutationFn: ({ id, action }: { id: string; action: string }) => unwrap(api.post(`/purchase-returns/${id}/${action}`)),
    onSuccess: invalidate,
    onError: (e) => alert(apiError(e)),
  });

  const subtotal = (po?.items ?? []).reduce((s: number, it: any) => s + (qtys[it.productId] ?? 0) * Number(it.price), 0);
  const tax = withTax ? subtotal * 0.11 : 0;

  return (
    <div>
      <PageHeader title="Retur ke Vendor (Nota Debit)" subtitle="Retur barang beli cacat → nota debit + stok keluar + kurangi hutang" action={<Button onClick={() => { setError(""); setOpen(true); }}>+ Retur Pembelian</Button>} />

      <Card>
        {list.isLoading ? <div className="p-8 text-center text-slate-400">Memuat...</div> : !list.data?.length ? <Empty msg="Belum ada retur pembelian" /> : (
          <Table head={["Nomor", "Tanggal", "Vendor", "PO Asal", "Alasan", "Total", "Status", "Nota Debit", ""]}>
            {list.data.map((r) => (
              <tr key={r.id} className="hover:bg-slate-50">
                <td className="px-4 py-3 font-medium">{r.number}</td>
                <td className="px-4 py-3 text-slate-500">{fmtDate(r.createdAt)}</td>
                <td className="px-4 py-3">{r.vendor.name}</td>
                <td className="px-4 py-3 text-slate-500">{r.purchaseOrder.number}</td>
                <td className="px-4 py-3 text-slate-400">{r.reason ?? "-"}</td>
                <td className="px-4 py-3">{fmtIDR(r.total)}</td>
                <td className="px-4 py-3"><span className={`px-2 py-0.5 rounded-full text-xs font-medium ${BADGE[r.status]?.cls}`}>{BADGE[r.status]?.label}</span></td>
                <td className="px-4 py-3 text-slate-500">{r.debitNote?.number ?? "-"}</td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  {r.status === "DRAFT" && <>
                    <Button variant="primary" onClick={() => act.mutate({ id: r.id, action: "approve" })}>Setujui</Button>
                    <Button variant="ghost" onClick={() => act.mutate({ id: r.id, action: "reject" })}>Tolak</Button>
                  </>}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>

      {open && (
        <Modal title="Retur Pembelian Baru" onClose={() => setOpen(false)}>
          <div className="space-y-3">
            <Field label="PO Asal (sudah diterima) *">
              <Select value={poId} onChange={(e) => { setPoId(e.target.value); setQtys({}); }}>
                <option value="">— pilih PO —</option>
                {sources.data?.map((p) => <option key={p.id} value={p.id}>{p.number} — {p.vendor.name}</option>)}
              </Select>
            </Field>
            {poId && po && (
              <div className="space-y-2">
                <div className="text-xs font-medium text-slate-600">Item diretur (isi qty)</div>
                {po.items.map((it: any) => (
                  <div key={it.id} className="flex items-center gap-2 text-sm">
                    <span className="flex-1">{it.product.name} <span className="text-slate-400 text-xs">(beli {Number(it.qty)})</span></span>
                    <Input className="w-20" type="number" min={0} max={Number(it.qty)} value={qtys[it.productId] ?? 0} onChange={(e) => setQtys({ ...qtys, [it.productId]: Math.min(Number(e.target.value), Number(it.qty)) })} />
                  </div>
                ))}
              </div>
            )}
            <Field label="Alasan Retur"><Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="cth: barang cacat / salah kirim" /></Field>
            <label className="flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" checked={withTax} onChange={(e) => setWithTax(e.target.checked)} /> Termasuk PPN 11%</label>
            {poId && (
              <div className="bg-slate-50 rounded-lg p-3 text-sm space-y-1">
                <div className="flex justify-between"><span className="text-slate-500">Subtotal</span><span>{fmtIDR(subtotal)}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">PPN Masukan</span><span>{fmtIDR(tax)}</span></div>
                <div className="flex justify-between font-semibold"><span>Total Nota Debit</span><span>{fmtIDR(subtotal + tax)}</span></div>
              </div>
            )}
            {error && <div className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</div>}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setOpen(false)}>Batal</Button>
              <Button disabled={create.isPending || !poId || subtotal <= 0} onClick={() => create.mutate()}>Simpan Draft</Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
