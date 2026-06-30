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
  vendor: { name: string };
  bill?: { number: string } | null;
}
interface Line { productId: string; qty: number; price: number; uomId?: string; batchNo?: string; expiryDate?: string }

export default function Purchasing() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [vendorId, setVendorId] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [withTax, setWithTax] = useState(true);
  const [lines, setLines] = useState<Line[]>([{ productId: "", qty: 1, price: 0 }]);
  const [error, setError] = useState("");

  const vendors = useOptions("/master/vendors", "vendors", (v) => ({ value: v.id, label: v.name }));
  const warehouses = useOptions("/master/warehouses", "warehouses", (w) => ({ value: w.id, label: w.name }));
  const products = useQuery({ queryKey: ["products", "options"], queryFn: () => unwrap<any[]>(api.get("/master/products", { params: { pageSize: 200 } })) });

  const orders = useQuery({ queryKey: ["purchase-orders"], queryFn: () => unwrap<Order[]>(api.get("/purchasing/orders")) });

  const create = useMutation({
    mutationFn: () => unwrap(api.post("/purchasing/orders", { vendorId, warehouseId, withTax, items: lines.filter((l) => l.productId && l.qty > 0).map((l) => ({ productId: l.productId, qty: l.qty, price: l.price, uomId: l.uomId || undefined, batchNo: l.batchNo || undefined, expiryDate: l.expiryDate || undefined })) })),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["purchase-orders"] }); setOpen(false); reset(); },
    onError: (e) => setError(apiError(e)),
  });
  const receive = useMutation({
    mutationFn: (id: string) => unwrap(api.post(`/purchasing/orders/${id}/receive`)),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["purchase-orders"] }); qc.invalidateQueries({ queryKey: ["stock"] }); qc.invalidateQueries({ queryKey: ["dashboard"] }); },
    onError: (e) => alert(apiError(e)),
  });

  function reset() { setVendorId(""); setWarehouseId(""); setLines([{ productId: "", qty: 1, price: 0 }]); setError(""); setWithTax(true); }
  function setLine(i: number, patch: Partial<Line>) { setLines(lines.map((l, idx) => (idx === i ? { ...l, ...patch } : l))); }
  function pickProduct(i: number, productId: string) {
    const p = products.data?.find((x) => x.id === productId);
    setLine(i, { productId, price: p ? Number(p.costPrice) : 0 });
  }
  const subtotal = lines.reduce((s, l) => s + l.qty * l.price, 0);
  const tax = withTax ? subtotal * 0.11 : 0;

  return (
    <div>
      <PageHeader title="Pembelian" subtitle="Purchase Order → Penerimaan (Procure-to-Pay)" action={<Button onClick={() => { reset(); setOpen(true); }}>+ Purchase Order</Button>} />

      <Card>
        {orders.isLoading ? (
          <div className="p-8 text-center text-slate-400">Memuat...</div>
        ) : !orders.data?.length ? (
          <Empty msg="Belum ada purchase order" />
        ) : (
          <Table head={["Nomor", "Tanggal", "Vendor", "Total", "Status", "Tagihan", ""]}>
            {orders.data.map((o) => (
              <tr key={o.id} className="hover:bg-slate-50">
                <td className="px-4 py-3 font-medium">{o.number}</td>
                <td className="px-4 py-3 text-slate-500">{fmtDate(o.createdAt)}</td>
                <td className="px-4 py-3">{o.vendor.name}</td>
                <td className="px-4 py-3">{fmtIDR(o.total)}</td>
                <td className="px-4 py-3"><Badge value={o.status} /></td>
                <td className="px-4 py-3 text-slate-500">{o.bill?.number ?? "-"}</td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  <Button variant="ghost" onClick={() => window.open(`/cetak/po/${o.id}`, "_blank")}>🖨️ PO</Button>
                  {o.status === "DRAFT" && <Button variant="primary" onClick={() => receive.mutate(o.id)} disabled={receive.isPending}>Terima Barang</Button>}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>

      {open && (
        <Modal title="Purchase Order Baru" onClose={() => setOpen(false)}>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Vendor *">
                <Select value={vendorId} onChange={(e) => setVendorId(e.target.value)}>
                  <option value="">— pilih —</option>
                  {vendors.map((v) => <option key={v.value} value={v.value}>{v.label}</option>)}
                </Select>
              </Field>
              <Field label="Gudang Tujuan *">
                <Select value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)}>
                  <option value="">— pilih —</option>
                  {warehouses.map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}
                </Select>
              </Field>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-medium text-slate-600">Item</div>
              {lines.map((l, i) => {
                const prod = products.data?.find((x) => x.id === l.productId) as any;
                return (
                <div key={i} className="border border-slate-100 rounded-lg p-2">
                  <div className="flex gap-2 items-center">
                    <Select className="flex-1" value={l.productId} onChange={(e) => pickProduct(i, e.target.value)}>
                      <option value="">— produk —</option>
                      {products.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </Select>
                    <Input className="w-16" type="number" value={l.qty} onChange={(e) => setLine(i, { qty: Number(e.target.value) })} />
                    <Input className="w-28" type="number" value={l.price} onChange={(e) => setLine(i, { price: Number(e.target.value) })} />
                    <UomSelect productId={l.productId} value={l.uomId ?? ""} onChange={(u) => setLine(i, { uomId: u })} className="w-24" />
                    <button onClick={() => setLines(lines.filter((_, idx) => idx !== i))} className="text-red-400 hover:text-red-600 px-1">×</button>
                  </div>
                  {prod?.trackExpiry && (
                    <div className="flex gap-2 items-center mt-2 pl-1">
                      <span className="text-[11px] text-rose-600 font-semibold">Batch/ED:</span>
                      <Input className="w-32" placeholder="No. Batch" value={l.batchNo ?? ""} onChange={(e) => setLine(i, { batchNo: e.target.value })} />
                      <Input className="w-40" type="date" value={l.expiryDate ?? ""} onChange={(e) => setLine(i, { expiryDate: e.target.value })} />
                      <span className="text-[11px] text-slate-400">tanggal kadaluarsa</span>
                    </div>
                  )}
                </div>
                );
              })}
              <Button variant="secondary" onClick={() => setLines([...lines, { productId: "", qty: 1, price: 0 }])}>+ Baris</Button>
            </div>

            <label className="flex items-center gap-2 text-sm text-slate-600">
              <input type="checkbox" checked={withTax} onChange={(e) => setWithTax(e.target.checked)} /> Kena PPN 11%
            </label>

            <div className="bg-slate-50 rounded-lg p-3 text-sm space-y-1">
              <div className="flex justify-between"><span className="text-slate-500">Subtotal</span><span>{fmtIDR(subtotal)}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">PPN</span><span>{fmtIDR(tax)}</span></div>
              <div className="flex justify-between font-semibold"><span>Total</span><span>{fmtIDR(subtotal + tax)}</span></div>
            </div>

            {error && <div className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</div>}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setOpen(false)}>Batal</Button>
              <Button disabled={create.isPending || !vendorId || !warehouseId} onClick={() => create.mutate()}>Simpan Draft</Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
