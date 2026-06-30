import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap, apiError } from "../lib/api";
import { useOptions } from "../components/CrudPage";
import { Button, Card, PageHeader, Field, Select, Input, Table, Empty, Modal, Badge } from "../components/ui";

const CHANNELS = ["SUPERMARKET", "MINIMARKET", "PASAR", "GROSIR", "APOTEK", "TOKO_OBAT", "SALON", "RUMAH_SAKIT", "KLINIK"];
const EMPTY = { name: "", buyProductId: "", minQty: "10", bonusProductId: "", bonusQty: "1", channel: "", active: true, startDate: "", endDate: "" };

export default function Promos() {
  const qc = useQueryClient();
  const products = useOptions("/master/products", "products", (p: any) => ({ value: p.id, label: `${p.sku} — ${p.name}` }));
  const promos = useQuery({ queryKey: ["promos"], queryFn: () => unwrap<any[]>(api.get("/master/promos")) });
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<any>(EMPTY);
  const set = (k: string, v: any) => setForm((f: any) => ({ ...f, [k]: v }));

  const save = useMutation({
    mutationFn: () => unwrap(api.post("/master/promos", { ...form, minQty: Number(form.minQty), bonusQty: Number(form.bonusQty), channel: form.channel || null, startDate: form.startDate || null, endDate: form.endDate || null })),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["promos"] }); setOpen(false); setForm(EMPTY); },
    onError: (e) => alert(apiError(e)),
  });
  const del = useMutation({ mutationFn: (id: string) => unwrap(api.delete(`/master/promos/${id}`)), onSuccess: () => qc.invalidateQueries({ queryKey: ["promos"] }) });
  const toggle = useMutation({ mutationFn: (p: any) => unwrap(api.put(`/master/promos/${p.id}`, { active: !p.active })), onSuccess: () => qc.invalidateQueries({ queryKey: ["promos"] }) });

  return (
    <div>
      <PageHeader title="Promo Bonus Barang" subtitle="Beli X gratis Y — otomatis ditambahkan ke order sebagai baris bonus (harga 0)" action={<Button onClick={() => { setForm(EMPTY); setOpen(true); }}>+ Promo</Button>} />

      <Card>
        {promos.isLoading ? <div className="p-8 text-center text-slate-400">Memuat…</div> : !promos.data?.length ? <Empty msg="Belum ada promo" /> : (
          <Table head={["Nama", "Syarat Beli", "Bonus", "Channel", "Periode", "Status", ""]}>
            {promos.data.map((p) => (
              <tr key={p.id} className="hover:bg-slate-50">
                <td className="px-4 py-3 font-medium">{p.name}</td>
                <td className="px-4 py-3">{p.buyProduct?.name} <span className="text-slate-400">≥ {Number(p.minQty)}</span></td>
                <td className="px-4 py-3 text-green-700">+ {Number(p.bonusQty)} {p.bonusProduct?.name}</td>
                <td className="px-4 py-3">{p.channel ? <span className="px-2 py-0.5 rounded-full bg-teal-50 text-teal-700 text-xs">{p.channel}</span> : <span className="text-slate-400 text-xs">semua</span>}</td>
                <td className="px-4 py-3 text-slate-500 text-xs">{p.startDate ? new Date(p.startDate).toLocaleDateString("id-ID") : "—"} s/d {p.endDate ? new Date(p.endDate).toLocaleDateString("id-ID") : "∞"}</td>
                <td className="px-4 py-3"><button onClick={() => toggle.mutate(p)}><Badge value={p.active ? "CONFIRMED" : "CANCELLED"} /> <span className="text-xs">{p.active ? "Aktif" : "Nonaktif"}</span></button></td>
                <td className="px-4 py-3 text-right"><button onClick={() => del.mutate(p.id)} className="text-red-400 hover:text-red-600">Hapus</button></td>
              </tr>
            ))}
          </Table>
        )}
      </Card>

      {open && (
        <Modal title="Promo Bonus Barang" onClose={() => setOpen(false)}>
          <div className="space-y-3">
            <Field label="Nama Promo *"><Input value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="cth: Beli 10 Gratis 1" /></Field>
            <div className="grid grid-cols-3 gap-2 items-end">
              <Field label="Produk dibeli *"><Select value={form.buyProductId} onChange={(e) => set("buyProductId", e.target.value)}><option value="">— pilih —</option>{products.map((p: any) => <option key={p.value} value={p.value}>{p.label}</option>)}</Select></Field>
              <Field label="Min. qty *"><Input type="number" min={1} value={form.minQty} onChange={(e) => set("minQty", e.target.value)} /></Field>
              <div className="text-center text-slate-400 pb-2">⟶ gratis</div>
            </div>
            <div className="grid grid-cols-3 gap-2 items-end">
              <Field label="Produk bonus *"><Select value={form.bonusProductId} onChange={(e) => set("bonusProductId", e.target.value)}><option value="">— pilih —</option>{products.map((p: any) => <option key={p.value} value={p.value}>{p.label}</option>)}</Select></Field>
              <Field label="Qty bonus *"><Input type="number" min={1} value={form.bonusQty} onChange={(e) => set("bonusQty", e.target.value)} /></Field>
              <Field label="Channel"><Select value={form.channel} onChange={(e) => set("channel", e.target.value)}><option value="">semua</option>{CHANNELS.map((c) => <option key={c} value={c}>{c}</option>)}</Select></Field>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Mulai (opsional)"><Input type="date" value={form.startDate} onChange={(e) => set("startDate", e.target.value)} /></Field>
              <Field label="Berakhir (opsional)"><Input type="date" value={form.endDate} onChange={(e) => set("endDate", e.target.value)} /></Field>
            </div>
            <p className="text-[11px] text-slate-400">Kelipatan otomatis: beli 25 dengan syarat 10 → 2× bonus. Berlaku saat staff/salesman buat order untuk outlet sesuai channel.</p>
            <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setOpen(false)}>Batal</Button><Button disabled={save.isPending || !form.name || !form.buyProductId || !form.bonusProductId} onClick={() => save.mutate()}>Simpan</Button></div>
          </div>
        </Modal>
      )}
    </div>
  );
}
