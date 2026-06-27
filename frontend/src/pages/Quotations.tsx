import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap, apiError } from "../lib/api";
import { useOptions } from "../components/CrudPage";
import { Button, Card, Empty, Field, Input, Modal, PageHeader, Select, Table, Badge, fmtIDR, fmtDate } from "../components/ui";

interface QLine { productId: string; qty: number; price: number }
interface Quotation { id: string; number: string; status: string; total: string; validUntil?: string; customer: { name: string }; items: any[] }

export default function Quotations() {
  const qc = useQueryClient();
  const customers = useOptions("/master/customers", "customers", (c) => ({ value: c.id, label: c.name }));
  const products = useQuery({ queryKey: ["products"], queryFn: () => unwrap<any[]>(api.get("/master/products", { params: { pageSize: 300 } })) });
  const warehouses = useOptions("/master/warehouses", "warehouses", (w) => ({ value: w.id, label: `${w.code} — ${w.name}` }));
  const list = useQuery({ queryKey: ["quotations"], queryFn: () => unwrap<Quotation[]>(api.get("/sales/quotations")) });

  const [open, setOpen] = useState(false);
  const [customerId, setCustomerId] = useState("");
  const [withTax, setWithTax] = useState(true);
  const [discount, setDiscount] = useState(0);
  const [validUntil, setValidUntil] = useState("");
  const [lines, setLines] = useState<QLine[]>([{ productId: "", qty: 1, price: 0 }]);
  const [err, setErr] = useState("");
  const [convId, setConvId] = useState<string | null>(null);
  const [convWh, setConvWh] = useState("");

  const subtotal = lines.reduce((s, l) => s + l.qty * l.price, 0);
  const disc = Math.min(discount, subtotal);
  const total = subtotal - disc + (withTax ? (subtotal - disc) * 0.11 : 0);

  const create = useMutation({
    mutationFn: () => unwrap(api.post("/sales/quotations", { customerId, withTax, discount, validUntil: validUntil || undefined, items: lines.filter((l) => l.productId && l.qty > 0) })),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["quotations"] }); setOpen(false); setCustomerId(""); setDiscount(0); setValidUntil(""); setLines([{ productId: "", qty: 1, price: 0 }]); setErr(""); },
    onError: (e) => setErr(apiError(e)),
  });
  const setStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => unwrap(api.post(`/sales/quotations/${id}/status`, { status })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["quotations"] }),
    onError: (e) => alert(apiError(e)),
  });
  const convert = useMutation({
    mutationFn: () => unwrap(api.post(`/sales/quotations/${convId}/convert`, { warehouseId: convWh })),
    onSuccess: (so: any) => { qc.invalidateQueries({ queryKey: ["quotations"] }); setConvId(null); setConvWh(""); alert(`Penawaran jadi Sales Order ${so.number} (DRAFT). Konfirmasi di menu Penjualan.`); },
    onError: (e) => alert(apiError(e)),
  });

  function setLine(i: number, patch: Partial<QLine>) { setLines(lines.map((l, idx) => (idx === i ? { ...l, ...patch } : l))); }
  function pickProduct(i: number, productId: string) { const p = products.data?.find((x) => x.id === productId); setLine(i, { productId, price: p ? Number(p.salePrice) : 0 }); }

  return (
    <div>
      <PageHeader title="Penawaran (Quotation)" subtitle="Penawaran harga ke pelanggan → bisa dijadikan Sales Order" action={<Button onClick={() => { setErr(""); setOpen(true); }}>+ Penawaran</Button>} />

      <Card>
        {list.isLoading ? <div className="p-8 text-center text-slate-400">Memuat...</div> : !list.data?.length ? <Empty msg="Belum ada penawaran" /> : (
          <Table head={["Nomor", "Pelanggan", "Berlaku s/d", "Total", "Status", ""]}>
            {list.data.map((q) => (
              <tr key={q.id} className="hover:bg-slate-50">
                <td className="px-4 py-3 font-medium">{q.number}</td>
                <td className="px-4 py-3">{q.customer.name}</td>
                <td className="px-4 py-3 text-slate-500">{q.validUntil ? fmtDate(q.validUntil) : "-"}</td>
                <td className="px-4 py-3">{fmtIDR(q.total)}</td>
                <td className="px-4 py-3"><Badge value={q.status === "CONVERTED" ? "INVOICED" : q.status === "ACCEPTED" ? "CONFIRMED" : q.status === "REJECTED" ? "CANCELLED" : "DRAFT"} /> <span className="text-xs text-slate-500">{q.status}</span></td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  {["DRAFT", "SENT"].includes(q.status) && <Button variant="ghost" onClick={() => setStatus.mutate({ id: q.id, status: "ACCEPTED" })}>Terima</Button>}
                  {q.status !== "CONVERTED" && q.status !== "REJECTED" && <Button variant="primary" onClick={() => { setConvId(q.id); setConvWh(""); }}>→ Jadikan SO</Button>}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>

      {open && (
        <Modal title="Penawaran Baru" onClose={() => setOpen(false)}>
          <div className="space-y-3">
            <Field label="Pelanggan *"><Select value={customerId} onChange={(e) => setCustomerId(e.target.value)}><option value="">— pilih —</option>{customers.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</Select></Field>
            <Field label="Berlaku s/d"><Input type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} /></Field>
            <div className="space-y-2">
              <div className="text-xs font-medium text-slate-600">Item</div>
              {lines.map((l, i) => (
                <div key={i} className="flex gap-2 items-center">
                  <Select className="flex-1" value={l.productId} onChange={(e) => pickProduct(i, e.target.value)}><option value="">— produk —</option>{products.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
                  <Input className="w-16" type="number" value={l.qty} onChange={(e) => setLine(i, { qty: Number(e.target.value) })} />
                  <Input className="w-28" type="number" value={l.price} onChange={(e) => setLine(i, { price: Number(e.target.value) })} />
                  <button onClick={() => setLines(lines.filter((_, idx) => idx !== i))} className="text-red-400 hover:text-red-600 px-1">×</button>
                </div>
              ))}
              <Button variant="secondary" onClick={() => setLines([...lines, { productId: "", qty: 1, price: 0 }])}>+ Baris</Button>
            </div>
            <div className="flex items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" checked={withTax} onChange={(e) => setWithTax(e.target.checked)} /> Kena PPN 11%</label>
              <label className="flex items-center gap-2 text-sm text-slate-600">Diskon (Rp)<input type="number" value={discount} onChange={(e) => setDiscount(Number(e.target.value) || 0)} className="w-28 px-2 py-1.5 rounded-lg border-2 border-slate-200 text-sm" /></label>
            </div>
            <div className="bg-slate-50 rounded-lg p-3 text-sm flex justify-between font-semibold"><span>Total</span><span>{fmtIDR(total)}</span></div>
            {err && <div className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{err}</div>}
            <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setOpen(false)}>Batal</Button><Button disabled={create.isPending || !customerId} onClick={() => create.mutate()}>Simpan Penawaran</Button></div>
          </div>
        </Modal>
      )}

      {convId && (
        <Modal title="Jadikan Sales Order" onClose={() => setConvId(null)}>
          <div className="space-y-3">
            <p className="text-sm text-slate-500">Pilih gudang pengiriman. Penawaran akan menjadi Sales Order berstatus DRAFT.</p>
            <Field label="Gudang *"><Select value={convWh} onChange={(e) => setConvWh(e.target.value)}><option value="">— pilih —</option>{warehouses.map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}</Select></Field>
            <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setConvId(null)}>Batal</Button><Button disabled={!convWh || convert.isPending} onClick={() => convert.mutate()}>Konversi</Button></div>
          </div>
        </Modal>
      )}
    </div>
  );
}
