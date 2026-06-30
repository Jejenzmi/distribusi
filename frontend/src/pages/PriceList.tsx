import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap, apiError } from "../lib/api";
import { useOptions } from "../components/CrudPage";
import { Button, Card, PageHeader, Field, Select, Input, Table, Empty } from "../components/ui";

const CHANNELS = ["SUPERMARKET", "MINIMARKET", "PASAR", "GROSIR", "APOTEK", "TOKO_OBAT", "SALON", "RUMAH_SAKIT", "KLINIK"];
const rupiah = (n: any) => "Rp " + Number(n || 0).toLocaleString("id-ID");

export default function PriceList() {
  const qc = useQueryClient();
  const products = useOptions("/master/products", "products", (p: any) => ({ value: p.id, label: `${p.sku} — ${p.name}`, salePrice: p.salePrice }));
  const [productId, setProductId] = useState("");
  const prices = useQuery({ queryKey: ["product-prices", productId], queryFn: () => unwrap<any[]>(api.get(`/master/product-prices?productId=${productId}`)), enabled: !!productId });

  const [form, setForm] = useState<{ channel: string; minQty: string; price: string }>({ channel: "", minQty: "1", price: "" });
  const save = useMutation({
    mutationFn: () => unwrap(api.post("/master/product-prices", { productId, channel: form.channel || null, minQty: Number(form.minQty), price: Number(form.price) })),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["product-prices"] }); setForm({ channel: "", minQty: "1", price: "" }); },
    onError: (e) => alert(apiError(e)),
  });
  const del = useMutation({ mutationFn: (id: string) => unwrap(api.delete(`/master/product-prices/${id}`)), onSuccess: () => qc.invalidateQueries({ queryKey: ["product-prices"] }) });

  const sel = products.find((p: any) => p.value === productId) as any;

  return (
    <div>
      <PageHeader title="Daftar Harga (Price-List)" subtitle="Harga jual per channel outlet + jenjang diskon kuantitas (tier). Otomatis dipakai saat ambil order." />

      <Card className="p-4 mb-4">
        <Field label="Produk">
          <Select value={productId} onChange={(e) => setProductId(e.target.value)}><option value="">— pilih produk —</option>{products.map((p: any) => <option key={p.value} value={p.value}>{p.label}</option>)}</Select>
        </Field>
        {sel && <p className="text-xs text-slate-500 mt-2">Harga dasar produk (fallback bila tak ada baris cocok): <b>{rupiah(sel.salePrice)}</b></p>}
      </Card>

      {!productId ? <Card><div className="p-8 text-center text-slate-400">Pilih produk untuk mengatur harganya.</div></Card> : (
        <>
          <Card className="mb-4">
            {!prices.data?.length ? <Empty msg="Belum ada baris harga — pakai harga dasar produk" /> : (
              <Table head={["Channel", "Min. Qty (tier)", "Harga / satuan", ""]}>
                {prices.data.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">{r.channel ? <span className="px-2 py-0.5 rounded-full bg-teal-50 text-teal-700 text-xs font-medium">{r.channel}</span> : <span className="text-slate-400 text-xs">umum (semua channel)</span>}</td>
                    <td className="px-4 py-3">≥ {Number(r.minQty)}</td>
                    <td className="px-4 py-3 font-medium">{rupiah(r.price)}</td>
                    <td className="px-4 py-3 text-right"><button onClick={() => del.mutate(r.id)} className="text-red-400 hover:text-red-600">Hapus</button></td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>

          <Card className="p-4">
            <div className="font-semibold text-slate-700 mb-3">Tambah baris harga</div>
            <div className="grid sm:grid-cols-4 gap-3 items-end">
              <Field label="Channel"><Select value={form.channel} onChange={(e) => setForm({ ...form, channel: e.target.value })}><option value="">umum (semua)</option>{CHANNELS.map((c) => <option key={c} value={c}>{c}</option>)}</Select></Field>
              <Field label="Min. Qty (tier)"><Input type="number" min={1} value={form.minQty} onChange={(e) => setForm({ ...form, minQty: e.target.value })} /></Field>
              <Field label="Harga / satuan"><Input type="number" min={0} value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} /></Field>
              <Button disabled={!form.price || save.isPending} onClick={() => save.mutate()}>+ Tambah</Button>
            </div>
            <p className="text-[11px] text-slate-400 mt-3">Contoh tier: APOTEK ≥1 = Rp 10.000, APOTEK ≥12 = Rp 9.000 (harga grosir per lusin). Saat order qty ≥ 12 untuk outlet APOTEK, harga 9.000 otomatis dipakai.</p>
          </Card>
        </>
      )}
    </div>
  );
}
