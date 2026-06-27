import { useRef, useState } from "react";
import { CrudPage, useOptions } from "../components/CrudPage";
import { api, apiError } from "../lib/api";
import { Button, Modal, Field, Select, fmtIDR } from "../components/ui";

interface Product {
  id: string;
  sku: string;
  name: string;
  brand?: string;
  category?: { name: string };
  principal?: { name: string };
  uom?: { code: string };
  costPrice: string;
  salePrice: string;
  minStock: string;
  isActive: boolean;
}

export default function Products() {
  const categories = useOptions("/master/categories", "categories", (c) => ({ value: c.id, label: c.name }));
  const uoms = useOptions("/master/uoms", "uoms", (u) => ({ value: u.id, label: `${u.code} — ${u.name}` }));
  const principals = useOptions("/master/principals", "principals", (p) => ({ value: p.id, label: p.name }));

  return (
    <CrudPage<Product>
      title="Produk"
      subtitle="Katalog barang dari prinsipal — DBM mendistribusikan, bukan memproduksi"
      endpoint="/master/products"
      queryKey="products"
      headerExtra={<ImportProducts principals={principals} />}
      columns={[
        { header: "SKU", render: (r) => <span className="font-medium">{r.sku}</span> },
        { header: "Nama", render: (r) => r.name },
        { header: "Merek", render: (r) => r.brand ?? "-" },
        { header: "Prinsipal", render: (r) => r.principal?.name ?? "-" },
        { header: "Satuan", render: (r) => r.uom?.code ?? "-" },
        { header: "Harga Jual", render: (r) => fmtIDR(r.salePrice) },
      ]}
      fields={[
        { name: "sku", label: "SKU", required: true, editable: false },
        { name: "name", label: "Nama Produk", required: true },
        { name: "brand", label: "Merek" },
        { name: "principalId", label: "Prinsipal (pemilik merek)", type: "select", options: principals },
        { name: "categoryId", label: "Kategori", type: "select", options: categories },
        { name: "uomId", label: "Satuan Dasar", type: "select", required: true, options: uoms },
        { name: "costPrice", label: "Harga Beli", type: "number" },
        { name: "salePrice", label: "Harga Jual", type: "number" },
        { name: "minStock", label: "Min Stok (ROP)", type: "number" },
      ]}
    />
  );
}

/** Impor katalog produk prinsipal dari file CSV/Excel(CSV). */
function ImportProducts({ principals }: { principals: { value: string; label: string }[] }) {
  const [open, setOpen] = useState(false);
  const [principalId, setPrincipalId] = useState("");
  const [rows, setRows] = useState<any[]>([]);
  const [result, setResult] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  function parseCSV(text: string) {
    const lines = text.split(/\r?\n/).filter((l) => l.trim());
    if (!lines.length) return [];
    const header = lines[0].split(/[,;]/).map((h) => h.trim().toLowerCase());
    const idx = (k: string) => header.indexOf(k);
    return lines.slice(1).map((line) => {
      const c = line.split(/[,;]/).map((x) => x.trim());
      return {
        sku: c[idx("sku")] ?? "",
        name: c[idx("name")] ?? c[idx("nama")] ?? "",
        brand: c[idx("brand")] ?? c[idx("merek")] ?? "",
        uomCode: c[idx("uom")] ?? c[idx("satuan")] ?? "",
        costPrice: Number(c[idx("costprice")] ?? c[idx("hargabeli")] ?? 0) || 0,
        salePrice: Number(c[idx("saleprice")] ?? c[idx("hargajual")] ?? 0) || 0,
        minStock: Number(c[idx("minstock")] ?? 0) || 0,
      };
    }).filter((r) => r.sku && r.name);
  }

  async function doImport() {
    setBusy(true); setResult("");
    try {
      const r = await api.post("/master/products/import", { principalId: principalId || undefined, items: rows });
      const d = r.data.data;
      setResult(`✅ Berhasil: ${d.created} produk baru, ${d.updated} diperbarui (total ${d.total}).`);
      setRows([]);
      if (fileRef.current) fileRef.current.value = "";
    } catch (e) {
      setResult("❌ " + apiError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button variant="secondary" onClick={() => { setOpen(true); setResult(""); }}>📥 Impor Katalog</Button>
      {open && (
        <Modal title="Impor Katalog Produk Prinsipal" onClose={() => setOpen(false)}>
          <div className="space-y-3">
            <p className="text-sm text-slate-500">Unggah file <b>CSV</b> berisi kolom: <code className="bg-slate-100 px-1 rounded">sku, name, brand, uom, costPrice, salePrice, minStock</code>. Produk dengan SKU sama akan diperbarui.</p>
            <Field label="Prinsipal (pemilik katalog)">
              <Select value={principalId} onChange={(e) => setPrincipalId(e.target.value)}>
                <option value="">— pilih prinsipal —</option>
                {principals.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
              </Select>
            </Field>
            <Field label="File CSV">
              <input ref={fileRef} type="file" accept=".csv,text/csv" className="block w-full text-sm"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) setRows(parseCSV(await f.text()));
                }} />
            </Field>
            {rows.length > 0 && <div className="text-sm bg-teal-50 rounded-lg px-3 py-2">{rows.length} baris siap diimpor. Contoh: <b>{rows[0].sku}</b> — {rows[0].name}</div>}
            {result && <div className={`text-sm rounded-lg px-3 py-2 ${result.startsWith("✅") ? "bg-green-50 text-green-700" : "bg-red-50 text-red-600"}`}>{result}</div>}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setOpen(false)}>Tutup</Button>
              <Button disabled={busy || !rows.length} onClick={doImport}>{busy ? "Mengimpor…" : `Impor ${rows.length || ""} Produk`}</Button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
