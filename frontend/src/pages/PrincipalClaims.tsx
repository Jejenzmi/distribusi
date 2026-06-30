import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap, apiError } from "../lib/api";
import { useOptions } from "../components/CrudPage";
import { Button, Card, PageHeader, Field, Select, Input, Table, Empty, Modal, Badge } from "../components/ui";

const rupiah = (n: any) => "Rp " + Number(n || 0).toLocaleString("id-ID");
const TYPES: Record<string, string> = { EXPIRED: "Klaim Kadaluarsa", DAMAGED: "Klaim Rusak", RETURN: "Retur ke Prinsipal", REBATE: "Rebate/Insentif" };
const GOODS = ["EXPIRED", "DAMAGED", "RETURN"];

export default function PrincipalClaims() {
  const qc = useQueryClient();
  const vendors = useOptions("/master/vendors", "vendors", (v: any) => ({ value: v.id, label: v.name, isPrincipal: v.isPrincipal }));
  const principals = vendors.filter((v: any) => v.isPrincipal);
  const products = useOptions("/master/products", "products", (p: any) => ({ value: p.id, label: `${p.sku} — ${p.name}`, costPrice: p.costPrice }));
  const warehouses = useOptions("/master/warehouses", "warehouses", (w: any) => ({ value: w.id, label: w.name }));
  const claims = useQuery({ queryKey: ["claims"], queryFn: () => unwrap<any[]>(api.get("/principal-claims")) });
  const [open, setOpen] = useState(false);
  const [settle, setSettle] = useState<any>(null);

  const status = useMutation({ mutationFn: ({ id, status }: any) => unwrap(api.post(`/principal-claims/${id}/status`, { status })), onSuccess: () => qc.invalidateQueries({ queryKey: ["claims"] }), onError: (e) => alert(apiError(e)) });
  const doSettle = useMutation({ mutationFn: ({ id, method }: any) => unwrap(api.post(`/principal-claims/${id}/settle`, { method })), onSuccess: () => { qc.invalidateQueries({ queryKey: ["claims"] }); setSettle(null); }, onError: (e) => alert(apiError(e)) });

  return (
    <div>
      <PageHeader title="Klaim & Rebate Prinsipal" subtitle="Klaim barang ED/rusak/retur + rebate/insentif — jurnal otomatis saat diselesaikan" action={<Button onClick={() => setOpen(true)}>+ Klaim</Button>} />

      <Card>
        {claims.isLoading ? <div className="p-8 text-center text-slate-400">Memuat…</div> : !claims.data?.length ? <Empty msg="Belum ada klaim" /> : (
          <Table head={["No", "Prinsipal", "Jenis", "Nilai", "Status", "Aksi"]}>
            {claims.data.map((c) => (
              <tr key={c.id} className="hover:bg-slate-50">
                <td className="px-4 py-3 font-medium">{c.number}</td>
                <td className="px-4 py-3">{c.principal?.name}</td>
                <td className="px-4 py-3 text-slate-600">{TYPES[c.type] ?? c.type}</td>
                <td className="px-4 py-3 font-medium">{rupiah(c.amount)}</td>
                <td className="px-4 py-3"><Badge value={c.status === "SETTLED" ? "PAID" : c.status === "APPROVED" ? "CONFIRMED" : c.status === "REJECTED" ? "CANCELLED" : "DRAFT"} /> <span className="text-xs text-slate-500">{c.status}</span></td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  {c.status === "DRAFT" && <Button variant="ghost" onClick={() => status.mutate({ id: c.id, status: "SUBMITTED" })}>Ajukan</Button>}
                  {c.status === "SUBMITTED" && <><Button variant="ghost" onClick={() => status.mutate({ id: c.id, status: "APPROVED" })}>Setujui</Button><Button variant="ghost" onClick={() => status.mutate({ id: c.id, status: "REJECTED" })}>Tolak</Button></>}
                  {c.status === "APPROVED" && <Button variant="primary" onClick={() => setSettle(c)}>Selesaikan</Button>}
                  {c.status === "SETTLED" && <span className="text-xs text-green-600">✓ {c.settleMethod === "CASH" ? "Tunai" : "Nota Kredit"}</span>}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>

      {open && <CreateModal principals={principals} products={products} warehouses={warehouses} onClose={() => setOpen(false)} onSaved={() => { qc.invalidateQueries({ queryKey: ["claims"] }); setOpen(false); }} />}
      {settle && (
        <Modal title={`Selesaikan ${settle.number}`} onClose={() => setSettle(null)}>
          <div className="space-y-3">
            <p className="text-sm text-slate-600">Nilai <b>{rupiah(settle.amount)}</b> — pilih cara penyelesaian (jurnal otomatis):</p>
            <div className="grid grid-cols-1 gap-2">
              <button onClick={() => doSettle.mutate({ id: settle.id, method: "AP_CREDIT" })} disabled={doSettle.isPending} className="text-left border-2 border-slate-200 rounded-xl p-3 hover:border-teal-400">
                <div className="font-semibold">Nota Kredit (kurangi hutang)</div>
                <div className="text-xs text-slate-500">Dr Hutang Usaha / Cr {GOODS.includes(settle.type) ? "Persediaan" : "Pendapatan Lain"}</div>
              </button>
              <button onClick={() => doSettle.mutate({ id: settle.id, method: "CASH" })} disabled={doSettle.isPending} className="text-left border-2 border-slate-200 rounded-xl p-3 hover:border-teal-400">
                <div className="font-semibold">Diganti Tunai</div>
                <div className="text-xs text-slate-500">Dr Kas / Cr {GOODS.includes(settle.type) ? "Persediaan" : "Pendapatan Lain"}</div>
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function CreateModal({ principals, products, warehouses, onClose, onSaved }: any) {
  const [principalId, setPrincipalId] = useState("");
  const [type, setType] = useState("DAMAGED");
  const [warehouseId, setWarehouseId] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [items, setItems] = useState<any[]>([{ productId: "", qty: 1, unitCost: "" }]);
  const isGoods = GOODS.includes(type);
  const save = useMutation({
    mutationFn: () => unwrap(api.post("/principal-claims", {
      principalId, type, note,
      ...(isGoods ? { warehouseId, items: items.filter((i) => i.productId).map((i) => ({ productId: i.productId, qty: Number(i.qty), unitCost: i.unitCost ? Number(i.unitCost) : undefined })) } : { amount: Number(amount) }),
    })),
    onSuccess: onSaved,
    onError: (e) => alert(apiError(e)),
  });
  return (
    <Modal title="Klaim / Rebate Prinsipal" onClose={onClose}>
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Prinsipal *"><Select value={principalId} onChange={(e) => setPrincipalId(e.target.value)}><option value="">— pilih —</option>{principals.map((p: any) => <option key={p.value} value={p.value}>{p.label}</option>)}</Select></Field>
          <Field label="Jenis *"><Select value={type} onChange={(e) => setType(e.target.value)}>{Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
        </div>
        {isGoods ? (
          <>
            <Field label="Gudang asal barang *"><Select value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)}><option value="">— pilih —</option>{warehouses.map((w: any) => <option key={w.value} value={w.value}>{w.label}</option>)}</Select></Field>
            <div className="text-xs font-medium text-slate-600">Barang diklaim</div>
            {items.map((it, i) => (
              <div key={i} className="flex gap-2 items-center">
                <Select className="flex-1" value={it.productId} onChange={(e) => { const p = products.find((x: any) => x.value === e.target.value); setItems(items.map((x, j) => j === i ? { ...x, productId: e.target.value, unitCost: x.unitCost || (p?.costPrice ?? "") } : x)); }}><option value="">— produk —</option>{products.map((p: any) => <option key={p.value} value={p.value}>{p.label}</option>)}</Select>
                <Input className="w-16" type="number" placeholder="qty" value={it.qty} onChange={(e) => setItems(items.map((x, j) => j === i ? { ...x, qty: e.target.value } : x))} />
                <Input className="w-24" type="number" placeholder="HPP" value={it.unitCost} onChange={(e) => setItems(items.map((x, j) => j === i ? { ...x, unitCost: e.target.value } : x))} />
                <button onClick={() => setItems(items.filter((_, j) => j !== i))} className="text-red-400 px-1">×</button>
              </div>
            ))}
            <Button variant="secondary" onClick={() => setItems([...items, { productId: "", qty: 1, unitCost: "" }])}>+ Barang</Button>
          </>
        ) : (
          <Field label="Nominal Rebate/Insentif (Rp) *"><Input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        )}
        <Field label="Catatan"><Input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <p className="text-[11px] text-slate-400">Klaim barang akan mengeluarkan stok dari gudang & menjurnal saat diselesaikan. Stok ED/rusak harus tersedia.</p>
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>Batal</Button><Button disabled={save.isPending || !principalId || (isGoods ? !warehouseId : !amount)} onClick={() => save.mutate()}>Simpan</Button></div>
      </div>
    </Modal>
  );
}
