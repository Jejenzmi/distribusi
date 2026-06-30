import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap, apiError } from "../lib/api";
import { useOptions } from "../components/CrudPage";
import { Button, Card, PageHeader, Field, Select, Input, Table, Empty } from "../components/ui";

export default function OutletTargets() {
  const qc = useQueryClient();
  const customers = useOptions("/master/customers", "customers", (c: any) => ({ value: c.id, label: c.name }));
  const products = useOptions("/master/products", "products", (p: any) => ({ value: p.id, label: `${p.sku} — ${p.name}` }));
  const [customerId, setCustomerId] = useState("");
  const targets = useQuery({ queryKey: ["targets", customerId], queryFn: () => unwrap<any[]>(api.get(`/sfa/customers/${customerId}/targets`)), enabled: !!customerId });

  const [productId, setProductId] = useState("");
  const [qty, setQty] = useState("");
  const save = useMutation({
    mutationFn: () => unwrap(api.put(`/sfa/customers/${customerId}/targets`, { productId, targetQty: Number(qty) })),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["targets"] }); setProductId(""); setQty(""); },
    onError: (e) => alert(apiError(e)),
  });
  const del = useMutation({ mutationFn: (id: string) => unwrap(api.delete(`/sfa/targets/${id}`)), onSuccess: () => qc.invalidateQueries({ queryKey: ["targets"] }) });

  return (
    <div>
      <PageHeader title="Target Stok Outlet (Par Level)" subtitle="Stok ideal tiap produk per outlet — dasar saran reorder otomatis saat ambil order" />

      <Card className="p-4 mb-4">
        <Field label="Outlet / Pelanggan">
          <Select value={customerId} onChange={(e) => setCustomerId(e.target.value)}><option value="">— pilih outlet —</option>{customers.map((c: any) => <option key={c.value} value={c.value}>{c.label}</option>)}</Select>
        </Field>
      </Card>

      {!customerId ? <Card><div className="p-8 text-center text-slate-400">Pilih outlet untuk mengatur target stoknya.</div></Card> : (
        <>
          <Card className="mb-4">
            {!targets.data?.length ? <Empty msg="Belum ada target untuk outlet ini" /> : (
              <Table head={["Produk", "Target (par level)", ""]}>
                {targets.data.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">{t.product?.name} <span className="text-slate-400 text-xs">{t.product?.sku}</span></td>
                    <td className="px-4 py-3 font-medium">{Number(t.targetQty)}</td>
                    <td className="px-4 py-3 text-right"><button onClick={() => del.mutate(t.id)} className="text-red-400 hover:text-red-600">Hapus</button></td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>
          <Card className="p-4">
            <div className="font-semibold text-slate-700 mb-3">Tambah / ubah target</div>
            <div className="grid sm:grid-cols-3 gap-3 items-end">
              <Field label="Produk"><Select value={productId} onChange={(e) => setProductId(e.target.value)}><option value="">— pilih —</option>{products.map((p: any) => <option key={p.value} value={p.value}>{p.label}</option>)}</Select></Field>
              <Field label="Target qty (stok ideal)"><Input type="number" min={0} value={qty} onChange={(e) => setQty(e.target.value)} /></Field>
              <Button disabled={!productId || !qty || save.isPending} onClick={() => save.mutate()}>Simpan</Button>
            </div>
            <p className="text-[11px] text-slate-400 mt-3">Saat salesman pakai "Saran cek stok", qty order otomatis = target − stok rak terakhir. Produk yang sama menimpa target lama.</p>
          </Card>
        </>
      )}
    </div>
  );
}
