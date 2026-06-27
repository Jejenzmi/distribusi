import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap, apiError } from "../lib/api";
import { useOptions } from "../components/CrudPage";
import { Button, Card, Empty, Field, Input, Modal, PageHeader, Select, fmtNum } from "../components/ui";

interface BinStock { id: string; qty: string; product: { name: string; sku: string } }
interface Bin { id: string; code: string; zone?: string; rack?: string; warehouse: { code: string; name: string }; stock: BinStock[] }

export default function WMS() {
  const qc = useQueryClient();
  const [whId, setWhId] = useState("");
  const [openBin, setOpenBin] = useState(false);
  const [openPut, setOpenPut] = useState(false);
  const [binForm, setBinForm] = useState<any>({});
  const [put, setPut] = useState<any>({});
  const [error, setError] = useState("");

  const warehouses = useOptions("/master/warehouses", "warehouses", (w) => ({ value: w.id, label: `${w.code} — ${w.name}` }));
  const products = useQuery({ queryKey: ["products", "options"], queryFn: () => unwrap<any[]>(api.get("/master/products", { params: { pageSize: 200 } })) });
  const bins = useQuery({ queryKey: ["bins", whId], queryFn: () => unwrap<Bin[]>(api.get("/wms/bins", { params: whId ? { warehouseId: whId } : {} })) });

  const invalidate = () => qc.invalidateQueries({ queryKey: ["bins"] });
  const createBin = useMutation({
    mutationFn: () => unwrap(api.post("/wms/bins", { ...binForm, warehouseId: whId || binForm.warehouseId })),
    onSuccess: () => { invalidate(); setOpenBin(false); setBinForm({}); setError(""); },
    onError: (e) => setError(apiError(e)),
  });
  const doPutaway = useMutation({
    mutationFn: () => unwrap(api.post("/wms/putaway", put)),
    onSuccess: () => { invalidate(); setOpenPut(false); setPut({}); setError(""); },
    onError: (e) => setError(apiError(e)),
  });

  const binOptions = (bins.data ?? []).map((b) => ({ value: b.id, label: `${b.code} (${b.warehouse.code})` }));

  return (
    <div>
      <PageHeader title="WMS — Lokasi & Putaway" subtitle="Tata letak gudang: Zona/Rak/Bin, penempatan barang, panduan picking"
        action={<div className="flex gap-2"><Button variant="secondary" onClick={() => { setError(""); setOpenBin(true); }}>+ Bin</Button><Button onClick={() => { setError(""); setOpenPut(true); }}>+ Putaway</Button></div>} />

      <div className="mb-4 max-w-xs">
        <Select value={whId} onChange={(e) => setWhId(e.target.value)}>
          <option value="">— semua gudang —</option>
          {warehouses.map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}
        </Select>
      </div>

      {bins.isLoading ? <div className="text-slate-400">Memuat...</div> : !bins.data?.length ? <Card><Empty msg="Belum ada bin. Buat bin dulu." /></Card> : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {bins.data.map((b) => (
            <Card key={b.id} className="p-4">
              <div className="flex items-center justify-between mb-2">
                <div>
                  <div className="font-bold text-slate-800">📦 {b.code}</div>
                  <div className="text-xs text-slate-400">{b.warehouse.name}{b.zone ? ` · Zona ${b.zone}` : ""}{b.rack ? ` · Rak ${b.rack}` : ""}</div>
                </div>
              </div>
              {b.stock.filter((s) => Number(s.qty) > 0).length === 0 ? (
                <div className="text-xs text-slate-400 py-2">kosong</div>
              ) : (
                <div className="space-y-1">
                  {b.stock.filter((s) => Number(s.qty) > 0).map((s) => (
                    <div key={s.id} className="flex justify-between text-sm border-b border-slate-50 py-1 last:border-0">
                      <span className="text-slate-600">{s.product.sku} · {s.product.name}</span>
                      <span className="font-medium">{fmtNum(s.qty)}</span>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      {openBin && (
        <Modal title="Bin Baru" onClose={() => setOpenBin(false)}>
          <div className="space-y-3">
            <Field label="Gudang *">
              <Select value={whId || binForm.warehouseId || ""} onChange={(e) => setBinForm({ ...binForm, warehouseId: e.target.value })}>
                <option value="">— pilih —</option>
                {warehouses.map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}
              </Select>
            </Field>
            <Field label="Kode Bin *"><Input value={binForm.code ?? ""} onChange={(e) => setBinForm({ ...binForm, code: e.target.value })} placeholder="A-01-03" /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Zona"><Input value={binForm.zone ?? ""} onChange={(e) => setBinForm({ ...binForm, zone: e.target.value })} /></Field>
              <Field label="Rak"><Input value={binForm.rack ?? ""} onChange={(e) => setBinForm({ ...binForm, rack: e.target.value })} /></Field>
            </div>
            {error && <div className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</div>}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setOpenBin(false)}>Batal</Button>
              <Button disabled={createBin.isPending || !binForm.code || !(whId || binForm.warehouseId)} onClick={() => createBin.mutate()}>Simpan</Button>
            </div>
          </div>
        </Modal>
      )}

      {openPut && (
        <Modal title="Putaway — Tempatkan ke Bin" onClose={() => setOpenPut(false)}>
          <div className="space-y-3">
            <Field label="Bin *">
              <Select value={put.binId ?? ""} onChange={(e) => setPut({ ...put, binId: e.target.value })}>
                <option value="">— pilih bin —</option>
                {binOptions.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
              </Select>
            </Field>
            <Field label="Produk *">
              <Select value={put.productId ?? ""} onChange={(e) => setPut({ ...put, productId: e.target.value })}>
                <option value="">— pilih produk —</option>
                {products.data?.map((p) => <option key={p.id} value={p.id}>{p.sku} — {p.name}</option>)}
              </Select>
            </Field>
            <Field label="Qty (satuan dasar)"><Input type="number" value={put.qty ?? ""} onChange={(e) => setPut({ ...put, qty: Number(e.target.value) })} /></Field>
            <p className="text-xs text-slate-400">Tidak boleh melebihi stok gudang yang belum dialokasikan ke bin lain.</p>
            {error && <div className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</div>}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setOpenPut(false)}>Batal</Button>
              <Button disabled={doPutaway.isPending || !put.binId || !put.productId || !put.qty} onClick={() => doPutaway.mutate()}>Tempatkan</Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
