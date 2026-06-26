import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap, apiError } from "../lib/api";
import { Button, Card, Empty, Field, Input, Modal, PageHeader, Select, Table, Badge, fmtIDR, fmtDate } from "../components/ui";

interface Ret {
  id: string;
  number: string;
  status: string;
  total: string;
  reason?: string;
  createdAt: string;
  customer: { name: string };
  salesOrder: { number: string };
  creditNote?: { number: string } | null;
}
interface SoItem { id: string; productId: string; qty: string; price: string; product: { name: string } }

const RET_BADGE: Record<string, string> = { DRAFT: "DRAFT", APPROVED: "RECEIVED", REJECTED: "CANCELLED" };

export default function Returns() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [soId, setSoId] = useState("");
  const [reason, setReason] = useState("");
  const [withTax, setWithTax] = useState(true);
  const [qtys, setQtys] = useState<Record<string, number>>({});
  const [error, setError] = useState("");

  const returns = useQuery({ queryKey: ["returns"], queryFn: () => unwrap<Ret[]>(api.get("/returns")) });
  const invoicedOrders = useQuery({
    queryKey: ["invoiced-orders"],
    queryFn: () => unwrap<any[]>(api.get("/sales/orders", { params: { status: "INVOICED" } })),
  });
  const sourceOrder = useQuery({
    queryKey: ["so-detail", soId],
    queryFn: () => unwrap<{ items: SoItem[] }>(api.get(`/sales/orders/${soId}`)),
    enabled: !!soId,
  });

  const create = useMutation({
    mutationFn: () => {
      const items = (sourceOrder.data?.items ?? [])
        .filter((it) => (qtys[it.productId] ?? 0) > 0)
        .map((it) => ({ productId: it.productId, qty: qtys[it.productId], price: Number(it.price) }));
      return unwrap(api.post("/returns", { salesOrderId: soId, reason, withTax, items }));
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["returns"] }); setOpen(false); reset(); },
    onError: (e) => setError(apiError(e)),
  });
  const approve = useMutation({
    mutationFn: (id: string) => unwrap(api.post(`/returns/${id}/approve`)),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["returns"] });
      ["stock", "dashboard", "invoices", "ledger"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
    },
    onError: (e) => alert(apiError(e)),
  });
  const reject = useMutation({
    mutationFn: (id: string) => unwrap(api.post(`/returns/${id}/reject`)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["returns"] }),
  });

  function reset() { setSoId(""); setReason(""); setQtys({}); setError(""); setWithTax(true); }

  const items = sourceOrder.data?.items ?? [];
  const subtotal = items.reduce((s, it) => s + (qtys[it.productId] ?? 0) * Number(it.price), 0);
  const tax = withTax ? subtotal * 0.11 : 0;

  return (
    <div>
      <PageHeader title="Manajemen Retur (RMA)" subtitle="Retur pelanggan → QC → nota kredit + stok masuk + jurnal balik" action={<Button onClick={() => { reset(); setOpen(true); }}>+ Retur Penjualan</Button>} />

      <Card>
        {returns.isLoading ? (
          <div className="p-8 text-center text-slate-400">Memuat...</div>
        ) : !returns.data?.length ? (
          <Empty msg="Belum ada retur" />
        ) : (
          <Table head={["Nomor", "Tanggal", "Pelanggan", "Order Asal", "Alasan", "Total", "Status", "Nota Kredit", ""]}>
            {returns.data.map((r) => (
              <tr key={r.id} className="hover:bg-slate-50">
                <td className="px-4 py-3 font-medium">{r.number}</td>
                <td className="px-4 py-3 text-slate-500">{fmtDate(r.createdAt)}</td>
                <td className="px-4 py-3">{r.customer.name}</td>
                <td className="px-4 py-3 text-slate-500">{r.salesOrder.number}</td>
                <td className="px-4 py-3 text-slate-400">{r.reason ?? "-"}</td>
                <td className="px-4 py-3">{fmtIDR(r.total)}</td>
                <td className="px-4 py-3"><Badge value={RET_BADGE[r.status] ?? r.status} /></td>
                <td className="px-4 py-3 text-slate-500">{r.creditNote?.number ?? "-"}</td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  {r.status === "DRAFT" && (
                    <>
                      <Button variant="primary" onClick={() => approve.mutate(r.id)} disabled={approve.isPending}>Setujui</Button>
                      <Button variant="ghost" onClick={() => reject.mutate(r.id)}>Tolak</Button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>

      {open && (
        <Modal title="Retur Penjualan Baru" onClose={() => setOpen(false)}>
          <div className="space-y-3">
            <Field label="Order Asal (sudah difaktur) *">
              <Select value={soId} onChange={(e) => { setSoId(e.target.value); setQtys({}); }}>
                <option value="">— pilih order —</option>
                {invoicedOrders.data?.map((o) => (
                  <option key={o.id} value={o.id}>{o.number} — {o.customer.name}</option>
                ))}
              </Select>
            </Field>

            {soId && (
              <div className="space-y-2">
                <div className="text-xs font-medium text-slate-600">Item yang diretur (isi qty)</div>
                {items.map((it) => (
                  <div key={it.id} className="flex items-center gap-2 text-sm">
                    <span className="flex-1">{it.product.name}</span>
                    <span className="text-slate-400 text-xs">terjual {Number(it.qty)}</span>
                    <Input
                      className="w-20"
                      type="number"
                      min={0}
                      max={Number(it.qty)}
                      value={qtys[it.productId] ?? 0}
                      onChange={(e) => setQtys({ ...qtys, [it.productId]: Math.min(Number(e.target.value), Number(it.qty)) })}
                    />
                  </div>
                ))}
              </div>
            )}

            <Field label="Alasan Retur"><Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="cth: barang rusak / kadaluarsa" /></Field>
            <label className="flex items-center gap-2 text-sm text-slate-600">
              <input type="checkbox" checked={withTax} onChange={(e) => setWithTax(e.target.checked)} /> Termasuk PPN 11%
            </label>

            {soId && (
              <div className="bg-slate-50 rounded-lg p-3 text-sm space-y-1">
                <div className="flex justify-between"><span className="text-slate-500">Subtotal</span><span>{fmtIDR(subtotal)}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">PPN</span><span>{fmtIDR(tax)}</span></div>
                <div className="flex justify-between font-semibold"><span>Total Nota Kredit</span><span>{fmtIDR(subtotal + tax)}</span></div>
              </div>
            )}

            {error && <div className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</div>}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setOpen(false)}>Batal</Button>
              <Button disabled={create.isPending || !soId || subtotal <= 0} onClick={() => create.mutate()}>Simpan Draft</Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
