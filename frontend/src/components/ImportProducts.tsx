import { useRef, useState } from "react";
import { api, apiError } from "../lib/api";
import { Button, Modal, Field, Select } from "./ui";

/** Impor katalog produk prinsipal dari file CSV. Bisa dikunci ke 1 prinsipal. */
export function ImportProducts({ principals, fixedPrincipalId, label = "📥 Impor Katalog", variant = "secondary" }: {
  principals: { value: string; label: string }[];
  fixedPrincipalId?: string;
  label?: string;
  variant?: "primary" | "secondary";
}) {
  const [open, setOpen] = useState(false);
  const [principalId, setPrincipalId] = useState(fixedPrincipalId ?? "");
  const [rows, setRows] = useState<any[]>([]);
  const [result, setResult] = useState("");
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
        barcode: c[idx("barcode")] ?? "",
        name: c[idx("name")] ?? c[idx("nama")] ?? "",
        brand: c[idx("brand")] ?? c[idx("merek")] ?? "",
        uomCode: c[idx("uom")] ?? c[idx("satuan")] ?? "",
        costPrice: Number(c[idx("costprice")] ?? c[idx("hargabeli")] ?? 0) || 0,
        salePrice: Number(c[idx("saleprice")] ?? c[idx("hargajual")] ?? 0) || 0,
        minStock: Number(c[idx("minstock")] ?? 0) || 0,
      };
    }).filter((r) => r.sku && r.name);
  }

  function downloadTemplate() {
    const csv = "sku,barcode,name,brand,uom,costPrice,salePrice,minStock\r\nBMB-001,8991234567890,Bumbu Nasi Goreng 20g,DBM Tasty,PCS,1500,2500,50\r\n";
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv" }));
    a.download = "template-katalog-produk.csv";
    a.click();
    URL.revokeObjectURL(a.href);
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
      <Button variant={variant} onClick={() => { setOpen(true); setResult(""); setPrincipalId(fixedPrincipalId ?? principalId); }}>{label}</Button>
      {open && (
        <Modal title="Impor Katalog Produk Prinsipal" onClose={() => setOpen(false)}>
          <div className="space-y-3">
            <p className="text-sm text-slate-500">Unggah file <b>CSV</b> kolom: <code className="bg-slate-100 px-1 rounded text-xs">sku, barcode, name, brand, uom, costPrice, salePrice, minStock</code>. SKU sama → diperbarui.</p>
            <button onClick={downloadTemplate} className="text-xs font-medium text-teal-700 hover:underline">⬇ Unduh template CSV contoh</button>
            {!fixedPrincipalId && (
              <Field label="Prinsipal (pemilik katalog)">
                <Select value={principalId} onChange={(e) => setPrincipalId(e.target.value)}>
                  <option value="">— pilih prinsipal —</option>
                  {principals.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                </Select>
              </Field>
            )}
            <Field label="File CSV">
              <input ref={fileRef} type="file" accept=".csv,text/csv" className="block w-full text-sm"
                onChange={async (e) => { const f = e.target.files?.[0]; if (f) setRows(parseCSV(await f.text())); }} />
            </Field>
            {rows.length > 0 && <div className="text-sm bg-teal-50 rounded-lg px-3 py-2">{rows.length} baris siap. Contoh: <b>{rows[0].sku}</b> — {rows[0].name}</div>}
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
