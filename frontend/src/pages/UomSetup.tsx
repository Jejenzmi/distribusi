import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap, apiError } from "../lib/api";
import { useOptions } from "../components/CrudPage";
import { Button, Card, Field, Input, PageHeader, Select, Table } from "../components/ui";

interface UomRow { uomId: string; uom: { code: string; name: string }; factorToBase: string; isBase?: boolean }
interface Detail { product: { id: string; name: string; baseUom: { code: string; name: string } }; uoms: UomRow[] }

export default function UomSetup() {
  const qc = useQueryClient();
  const [productId, setProductId] = useState("");
  const [rows, setRows] = useState<{ uomId: string; factorToBase: number }[]>([]);
  const [msg, setMsg] = useState("");

  const products = useOptions("/master/products", "products", (p) => ({ value: p.id, label: `${p.sku} — ${p.name}` }));
  const uoms = useOptions("/master/uoms", "uoms", (u) => ({ value: u.id, label: `${u.code} — ${u.name}` }));
  const detail = useQuery({
    queryKey: ["product-uoms-setup", productId],
    queryFn: () => unwrap<Detail>(api.get(`/master/products/${productId}/uoms`)),
    enabled: !!productId,
  });

  useEffect(() => {
    if (detail.data) {
      setRows(detail.data.uoms.filter((u) => !u.isBase).map((u) => ({ uomId: u.uomId, factorToBase: Number(u.factorToBase) })));
    }
  }, [detail.data]);

  const save = useMutation({
    mutationFn: () => unwrap(api.put(`/master/products/${productId}/uoms`, { uoms: rows.filter((r) => r.uomId && r.factorToBase > 0) })),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["product-uoms-setup", productId] }); qc.invalidateQueries({ queryKey: ["product-uoms"] }); setMsg("Tersimpan ✓"); setTimeout(() => setMsg(""), 2000); },
    onError: (e) => setMsg(apiError(e)),
  });

  const baseCode = detail.data?.product.baseUom.code;

  return (
    <div>
      <PageHeader title="Satuan & Konversi" subtitle="Kemasan berjenjang per produk (Karton ⊃ Box ⊃ Botol ⊃ Satuan) — semua dihitung ke satuan dasar" />

      <Card className="p-5 max-w-2xl">
        <Field label="Pilih Produk">
          <Select value={productId} onChange={(e) => { setProductId(e.target.value); setMsg(""); }}>
            <option value="">— pilih produk —</option>
            {products.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </Select>
        </Field>

        {productId && detail.data && (
          <div className="mt-4 space-y-3">
            <div className="text-sm bg-slate-50 rounded-lg px-3 py-2">
              Satuan dasar (terkecil): <b>{baseCode}</b> — harga & stok disimpan per {baseCode}.
            </div>

            <Table head={["Kemasan", "Isi (= ? satuan dasar)", ""]}>
              {rows.map((r, i) => (
                <tr key={i}>
                  <td className="px-4 py-2">
                    <Select value={r.uomId} onChange={(e) => setRows(rows.map((x, idx) => idx === i ? { ...x, uomId: e.target.value } : x))}>
                      <option value="">— satuan —</option>
                      {uoms.map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}
                    </Select>
                  </td>
                  <td className="px-4 py-2">
                    <div className="flex items-center gap-2">
                      <Input className="w-32" type="number" value={r.factorToBase} onChange={(e) => setRows(rows.map((x, idx) => idx === i ? { ...x, factorToBase: Number(e.target.value) } : x))} />
                      <span className="text-xs text-slate-400">{baseCode}</span>
                    </div>
                  </td>
                  <td className="px-4 py-2 text-right">
                    <button onClick={() => setRows(rows.filter((_, idx) => idx !== i))} className="text-red-400 hover:text-red-600">×</button>
                  </td>
                </tr>
              ))}
            </Table>

            <Button variant="secondary" onClick={() => setRows([...rows, { uomId: "", factorToBase: 1 }])}>+ Kemasan</Button>

            <div className="flex items-center justify-between pt-2 border-t border-slate-100">
              <span className="text-sm text-green-600">{msg}</span>
              <Button disabled={save.isPending} onClick={() => save.mutate()}>Simpan Konversi</Button>
            </div>

            <p className="text-xs text-slate-400">Contoh: Botol = 30, Box = 720, Karton = 8640 (semua dalam {baseCode}). Nilai retur/jual otomatis = qty × faktor × harga per {baseCode}.</p>
          </div>
        )}
      </Card>
    </div>
  );
}
