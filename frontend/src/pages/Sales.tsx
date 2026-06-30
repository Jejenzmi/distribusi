import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap, apiError } from "../lib/api";
import { useOptions } from "../components/CrudPage";
import { UomSelect } from "../components/UomSelect";
import { Button, Card, Empty, Field, Input, Modal, PageHeader, Select, Table, Badge, fmtIDR, fmtDate } from "../components/ui";

interface Order {
  id: string;
  number: string;
  status: string;
  total: string;
  createdAt: string;
  customer: { name: string };
  invoice?: { number: string } | null;
}
interface Line { productId: string; qty: number; price: number; uomId?: string }

export default function Sales() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [customerId, setCustomerId] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [salesmanId, setSalesmanId] = useState("");
  const [withTax, setWithTax] = useState(true);
  const [discount, setDiscount] = useState(0);
  const [lines, setLines] = useState<Line[]>([{ productId: "", qty: 1, price: 0 }]);
  const [error, setError] = useState("");

  const customers = useOptions("/master/customers", "customers", (c) => ({ value: c.id, label: c.name }));
  const warehouses = useOptions("/master/warehouses", "warehouses", (w) => ({ value: w.id, label: w.name }));
  const salesmen = useOptions("/sfa/salesmen", "salesmen", (s) => ({ value: s.id, label: `${s.code} — ${s.name}` }));
  const products = useQuery({ queryKey: ["products", "options"], queryFn: () => unwrap<any[]>(api.get("/master/products", { params: { pageSize: 200 } })) });

  const orders = useQuery({ queryKey: ["sales-orders"], queryFn: () => unwrap<Order[]>(api.get("/sales/orders")) });

  const create = useMutation({
    mutationFn: () => unwrap(api.post("/sales/orders", { customerId, warehouseId, salesmanId: salesmanId || undefined, withTax, discount, items: lines.filter((l) => l.productId && l.qty > 0).map((l) => ({ productId: l.productId, qty: l.qty, price: l.price, uomId: l.uomId || undefined })) })),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["sales-orders"] });
      setOpen(false);
      reset();
    },
    onError: (e) => setError(apiError(e)),
  });

  const confirm = useMutation({
    mutationFn: (id: string) => unwrap(api.post(`/sales/orders/${id}/confirm`)),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["sales-orders"] }); qc.invalidateQueries({ queryKey: ["dashboard"] }); },
    onError: (e) => alert(apiError(e)),
  });
  const cancel = useMutation({
    mutationFn: (id: string) => unwrap(api.post(`/sales/orders/${id}/cancel`)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["sales-orders"] }),
  });

  function reset() {
    setCustomerId(""); setWarehouseId(""); setSalesmanId(""); setLines([{ productId: "", qty: 1, price: 0 }]); setError(""); setWithTax(true);
  }
  function setLine(i: number, patch: Partial<Line>) {
    setLines(lines.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
  }
  function pickProduct(i: number, productId: string) {
    const p = products.data?.find((x) => x.id === productId);
    setLine(i, { productId, price: p ? Number(p.salePrice) : 0 });
    resolvePrice(i, productId, lines[i]?.qty ?? 1);
  }
  // Autofill harga dari price-list (channel outlet + tier qty).
  async function resolvePrice(i: number, productId: string, qty: number, cust: string = customerId) {
    if (!productId || !cust) return;
    try {
      const r = await unwrap<{ price: number }>(api.get(`/sales/price?productId=${productId}&customerId=${cust}&qty=${qty}`));
      setLines((ls) => ls.map((l, idx) => (idx === i ? { ...l, price: r.price } : l)));
    } catch { /* fallback harga produk */ }
  }
  const subtotal = lines.reduce((s, l) => s + l.qty * l.price, 0);
  const disc = Math.min(discount, subtotal);
  const tax = withTax ? (subtotal - disc) * 0.11 : 0;
  const total = subtotal - disc + tax;

  const credit = useQuery({
    queryKey: ["credit-check", customerId, total],
    queryFn: () => unwrap<{ ok: boolean; creditLimit: number; outstanding: number; available: number; afterOrder: number }>(
      api.get("/risk/check", { params: { customerId, amount: total } }),
    ),
    enabled: !!customerId && open,
  });

  return (
    <div>
      <PageHeader title="Penjualan" subtitle="Sales Order → Faktur (Order-to-Cash)" action={<Button onClick={() => { reset(); setOpen(true); }}>+ Sales Order</Button>} />

      <Card>
        {orders.isLoading ? (
          <div className="p-8 text-center text-slate-400">Memuat...</div>
        ) : !orders.data?.length ? (
          <Empty msg="Belum ada sales order" />
        ) : (
          <Table head={["Nomor", "Tanggal", "Pelanggan", "Total", "Status", "Faktur", ""]}>
            {orders.data.map((o) => (
              <tr key={o.id} className="hover:bg-slate-50">
                <td className="px-4 py-3 font-medium">{o.number}</td>
                <td className="px-4 py-3 text-slate-500">{fmtDate(o.createdAt)}</td>
                <td className="px-4 py-3">{o.customer.name}</td>
                <td className="px-4 py-3">{fmtIDR(o.total)}</td>
                <td className="px-4 py-3"><Badge value={o.status} /></td>
                <td className="px-4 py-3 text-slate-500">{o.invoice?.number ?? "-"}</td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  {o.status === "DRAFT" && (
                    <>
                      <Button variant="primary" onClick={() => confirm.mutate(o.id)} disabled={confirm.isPending}>Konfirmasi</Button>
                      <Button variant="ghost" onClick={() => cancel.mutate(o.id)}>Batal</Button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>

      {open && (
        <Modal title="Sales Order Baru" onClose={() => setOpen(false)}>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Pelanggan *">
                <Select value={customerId} onChange={(e) => { setCustomerId(e.target.value); lines.forEach((l, i) => l.productId && resolvePrice(i, l.productId, l.qty, e.target.value)); }}>
                  <option value="">— pilih —</option>
                  {customers.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                </Select>
              </Field>
              <Field label="Gudang *">
                <Select value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)}>
                  <option value="">— pilih —</option>
                  {warehouses.map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}
                </Select>
              </Field>
            </div>

            <Field label="Salesman (opsional)">
              <Select value={salesmanId} onChange={(e) => setSalesmanId(e.target.value)}>
                <option value="">— tanpa salesman —</option>
                {salesmen.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </Select>
            </Field>

            <div className="space-y-2">
              <div className="text-xs font-medium text-slate-600">Item</div>
              {lines.map((l, i) => (
                <div key={i} className="flex gap-2 items-center">
                  <Select className="flex-1" value={l.productId} onChange={(e) => pickProduct(i, e.target.value)}>
                    <option value="">— produk —</option>
                    {products.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </Select>
                  <Input className="w-16" type="number" value={l.qty} onChange={(e) => { const q = Number(e.target.value); setLine(i, { qty: q }); if (l.productId) resolvePrice(i, l.productId, q); }} />
                  <Input className="w-28" type="number" value={l.price} onChange={(e) => setLine(i, { price: Number(e.target.value) })} />
                  <UomSelect productId={l.productId} value={l.uomId ?? ""} onChange={(u) => setLine(i, { uomId: u })} className="w-24" />
                  <button onClick={() => setLines(lines.filter((_, idx) => idx !== i))} className="text-red-400 hover:text-red-600 px-1">×</button>
                </div>
              ))}
              <Button variant="secondary" onClick={() => setLines([...lines, { productId: "", qty: 1, price: 0 }])}>+ Baris</Button>
            </div>

            <div className="flex items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-sm text-slate-600">
                <input type="checkbox" checked={withTax} onChange={(e) => setWithTax(e.target.checked)} /> Kena PPN 11%
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-600">
                Diskon Nota (Rp)
                <input type="number" value={discount} onChange={(e) => setDiscount(Number(e.target.value) || 0)} className="w-32 px-2 py-1.5 rounded-lg border-2 border-slate-200 text-sm" />
              </label>
            </div>

            <div className="bg-slate-50 rounded-lg p-3 text-sm space-y-1">
              <div className="flex justify-between"><span className="text-slate-500">Subtotal</span><span>{fmtIDR(subtotal)}</span></div>
              {disc > 0 && <div className="flex justify-between text-amber-700"><span>Diskon</span><span>− {fmtIDR(disc)}</span></div>}
              <div className="flex justify-between"><span className="text-slate-500">PPN</span><span>{fmtIDR(tax)}</span></div>
              <div className="flex justify-between font-semibold"><span>Total</span><span>{fmtIDR(total)}</span></div>
            </div>

            {customerId && credit.data && credit.data.creditLimit > 0 && (
              <div className={`text-sm rounded-lg px-3 py-2 ${credit.data.ok ? "bg-blue-50 text-blue-800" : "bg-red-50 text-red-700"}`}>
                {credit.data.ok
                  ? `✓ Dalam limit kredit. Sisa limit ${fmtIDR(credit.data.available)} (piutang berjalan ${fmtIDR(credit.data.outstanding)}).`
                  : `⚠ Melebihi limit kredit! Sisa limit ${fmtIDR(credit.data.available)}, order ini ${fmtIDR(total)}. Konfirmasi akan ditolak.`}
              </div>
            )}

            {error && <div className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</div>}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setOpen(false)}>Batal</Button>
              <Button disabled={create.isPending || !customerId || !warehouseId} onClick={() => create.mutate()}>Simpan Draft</Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
