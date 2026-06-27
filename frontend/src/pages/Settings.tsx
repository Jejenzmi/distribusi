import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, apiError } from "../lib/api";
import { Card, PageHeader, Button, Input, Field } from "../components/ui";
import { useAuth } from "../store/auth";

interface Settings {
  companyName: string; npwp: string; address: string; phone: string; email: string;
  ppnRate: number; inventoryMethod: "FIFO" | "LIFO" | "AVERAGE"; sopText: string;
}

const EMPTY: Settings = { companyName: "", npwp: "", address: "", phone: "", email: "", ppnRate: 0.11, inventoryMethod: "AVERAGE", sopText: "" };

export default function SettingsPage() {
  const isAdmin = useAuth((s) => s.user?.role === "admin");
  const [form, setForm] = useState<Settings>(EMPTY);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const q = useQuery({ queryKey: ["settings"], queryFn: async () => (await api.get("/settings")).data.data as Settings });
  useEffect(() => { if (q.data) setForm({ ...q.data, ppnRate: Number(q.data.ppnRate) }); }, [q.data]);

  const set = (k: keyof Settings, v: string | number) => setForm((f) => ({ ...f, [k]: v }));

  async function save() {
    setSaving(true); setMsg(null);
    try {
      await api.put("/settings", form);
      setMsg({ ok: true, text: "Pengaturan tersimpan. Parameter (mis. PPN) langsung berlaku untuk transaksi baru." });
    } catch (e) {
      setMsg({ ok: false, text: apiError(e) });
    } finally {
      setSaving(false);
    }
  }

  const ro = !isAdmin;

  return (
    <div>
      <PageHeader title="Pengaturan" subtitle="Profil perusahaan, parameter sistem, dan SOP" />

      {!isAdmin && (
        <div className="mb-4 text-sm bg-amber-50 border border-amber-200 text-amber-800 rounded-xl px-4 py-3">
          🔒 Hanya <b>admin</b> yang dapat mengubah pengaturan. Anda dapat melihat, tetapi tidak menyimpan.
        </div>
      )}
      {msg && (
        <div className={`mb-4 text-sm rounded-xl px-4 py-3 border ${msg.ok ? "bg-green-50 border-green-200 text-green-700" : "bg-red-50 border-red-100 text-red-600"}`}>{msg.text}</div>
      )}

      <div className="grid lg:grid-cols-2 gap-6">
        {/* Profil Perusahaan */}
        <Card className="p-6">
          <h2 className="font-bold text-slate-800 mb-4 flex items-center gap-2">🏢 Profil Perusahaan</h2>
          <p className="text-xs text-slate-500 -mt-3 mb-4">Dipakai pada header dokumen & e-Faktur (Coretax).</p>
          <div className="space-y-3">
            <Field label="Nama Perusahaan"><Input value={form.companyName} disabled={ro} onChange={(e) => set("companyName", e.target.value)} /></Field>
            <Field label="NPWP"><Input value={form.npwp} disabled={ro} placeholder="00.000.000.0-000.000" onChange={(e) => set("npwp", e.target.value)} /></Field>
            <Field label="Alamat"><Input value={form.address} disabled={ro} onChange={(e) => set("address", e.target.value)} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Telepon"><Input value={form.phone} disabled={ro} onChange={(e) => set("phone", e.target.value)} /></Field>
              <Field label="Email"><Input value={form.email} disabled={ro} onChange={(e) => set("email", e.target.value)} /></Field>
            </div>
          </div>
        </Card>

        {/* Parameter Sistem */}
        <div className="space-y-6">
          <Card className="p-6">
            <h2 className="font-bold text-slate-800 mb-4 flex items-center gap-2">⚙️ Parameter Keuangan</h2>
            <Field label="Tarif PPN (%)">
              <Input type="number" step="0.5" min={0} max={100} disabled={ro}
                value={(form.ppnRate * 100).toString()}
                onChange={(e) => set("ppnRate", (Number(e.target.value) || 0) / 100)} />
            </Field>
            <p className="text-xs text-slate-500 mt-2">Berlaku otomatis untuk faktur penjualan & pembelian baru (yang ber-PPN). Saat ini: <b>{(form.ppnRate * 100).toFixed(1)}%</b>.</p>

            <div className="mt-5 pt-4 border-t border-slate-100">
              <Field label="Metode Persediaan (penilaian HPP)">
                <select value={form.inventoryMethod} disabled={ro}
                  onChange={(e) => set("inventoryMethod", e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border-2 border-slate-200 text-sm bg-white focus:outline-none focus:ring-4 focus:ring-teal-500/10 focus:border-teal-500 transition disabled:bg-slate-50">
                  <option value="AVERAGE">AVERAGE — Rata-rata Bergerak (disarankan, sesuai PSAK)</option>
                  <option value="FIFO">FIFO — Masuk Pertama Keluar Pertama (sesuai PSAK)</option>
                  <option value="LIFO">LIFO — Masuk Terakhir Keluar Pertama</option>
                </select>
              </Field>
              <p className="text-xs text-slate-500 mt-2">Menentukan harga pokok (HPP) yang dibebankan saat penjualan, dari <b>lapisan biaya</b> tiap penerimaan barang. {form.inventoryMethod === "AVERAGE" ? "Rata-rata tertimbang stok berjalan." : form.inventoryMethod === "FIFO" ? "Stok lama (harga lama) keluar lebih dulu." : "Stok terbaru (harga baru) keluar lebih dulu — catatan: LIFO tidak diakui PSAK untuk laporan keuangan."}</p>
            </div>
          </Card>

          <Card className="p-6">
            <h2 className="font-bold text-slate-800 mb-3 flex items-center gap-2">🔢 Format Penomoran Dokumen</h2>
            <p className="text-xs text-slate-500 mb-3">Dikelola sistem (berurutan & anti-duplikat).</p>
            <div className="grid grid-cols-2 gap-2 text-sm">
              {[["Sales Order", "SO-xxxxx"], ["Faktur Jual", "INV-xxxxx"], ["Purchase Order", "PO-xxxxx"], ["Tagihan Beli", "BILL-xxxxx"], ["Surat Jalan", "DO-xxxxx"], ["Transfer", "TF-xxxxx"]].map(([k, v]) => (
                <div key={k} className="flex justify-between bg-slate-50 rounded-lg px-3 py-1.5"><span className="text-slate-500">{k}</span><span className="font-mono font-semibold text-slate-700">{v}</span></div>
              ))}
            </div>
          </Card>
        </div>
      </div>

      {/* SOP */}
      <Card className="p-6 mt-6">
        <h2 className="font-bold text-slate-800 mb-1 flex items-center gap-2">📋 SOP & Kebijakan Operasional</h2>
        <p className="text-xs text-slate-500 mb-3">Catat prosedur standar (alur penjualan, pembelian, retur, tutup buku, dll). Tampil sebagai acuan tim.</p>
        <textarea
          value={form.sopText} disabled={ro} rows={10}
          onChange={(e) => set("sopText", e.target.value)}
          placeholder={"Contoh:\n1. Penjualan: SO dibuat → cek limit kredit → konfirmasi → kirim (surat jalan + POD) → faktur → pembayaran.\n2. Pembelian: PO → terima barang (cek qty) → tagihan → bayar.\n3. Tutup buku: rekonsiliasi → tutup periode (snapshot tidak berubah)."}
          className="w-full rounded-xl border-2 border-slate-200 p-3 text-sm font-mono focus:outline-none focus:ring-4 focus:ring-teal-500/10 focus:border-teal-500 transition disabled:bg-slate-50"
        />
      </Card>

      {isAdmin && (
        <div className="mt-6 flex justify-end">
          <Button onClick={save} disabled={saving || q.isLoading}>{saving ? "Menyimpan..." : "💾 Simpan Pengaturan"}</Button>
        </div>
      )}
    </div>
  );
}
