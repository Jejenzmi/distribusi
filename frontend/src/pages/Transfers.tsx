import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap, apiError } from "../lib/api";
import { useOptions } from "../components/CrudPage";
import { UomSelect } from "../components/UomSelect";
import { Button, Card, Empty, Field, Input, Modal, PageHeader, Select, Table, fmtIDR, fmtDate } from "../components/ui";

interface TItem { id: string; qty: string; cost: string; subtotal: string; product: { name: string; sku: string } }
interface Transfer {
  id: string;
  number: string;
  status: string;
  totalCost: string;
  note?: string;
  createdAt: string;
  dispatchedAt?: string;
  receivedAt?: string;
  fromWarehouse: { code: string; name: string; branch?: { name: string } };
  toWarehouse: { code: string; name: string; branch?: { name: string } };
  items?: TItem[];
}
interface Line { productId: string; qty: number; uomId?: string }

const ST: Record<string, { label: string; cls: string }> = {
  REQUESTED: { label: "Diajukan", cls: "bg-slate-100 text-slate-600" },
  APPROVED: { label: "Disetujui", cls: "bg-blue-100 text-blue-700" },
  IN_TRANSIT: { label: "Dalam Perjalanan", cls: "bg-amber-100 text-amber-700" },
  RECEIVED: { label: "Diterima", cls: "bg-green-100 text-green-700" },
  REJECTED: { label: "Ditolak", cls: "bg-red-100 text-red-600" },
};
function Badge({ s }: { s: string }) {
  const x = ST[s] ?? { label: s, cls: "bg-slate-100" };
  return <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${x.cls}`}>{x.label}</span>;
}

export default function Transfers() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [note, setNote] = useState("");
  const [lines, setLines] = useState<Line[]>([{ productId: "", qty: 1 }]);
  const [error, setError] = useState("");

  const warehouses = useOptions("/master/warehouses", "warehouses", (w) => ({ value: w.id, label: `${w.code} — ${w.name}` }));
  const products = useQuery({ queryKey: ["products", "options"], queryFn: () => unwrap<any[]>(api.get("/master/products", { params: { pageSize: 200 } })) });
  const transfers = useQuery({ queryKey: ["transfers"], queryFn: () => unwrap<Transfer[]>(api.get("/transfers")) });
  const detail = useQuery({ queryKey: ["transfer", detailId], queryFn: () => unwrap<Transfer>(api.get(`/transfers/${detailId}`)), enabled: !!detailId });

  const invalidate = () => ["transfers", "transfer", "stock", "ledger"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));

  const create = useMutation({
    mutationFn: () => unwrap(api.post("/transfers", { fromWarehouseId: from, toWarehouseId: to, note, items: lines.filter((l) => l.productId && l.qty > 0).map((l) => ({ productId: l.productId, qty: l.qty, uomId: l.uomId || undefined })) })),
    onSuccess: () => { invalidate(); setOpen(false); setFrom(""); setTo(""); setNote(""); setLines([{ productId: "", qty: 1 }]); setError(""); },
    onError: (e) => setError(apiError(e)),
  });
  const act = useMutation({
    mutationFn: ({ id, action }: { id: string; action: string }) => unwrap(api.post(`/transfers/${id}/${action}`)),
    onSuccess: invalidate,
    onError: (e) => alert(apiError(e)),
  });

  const wh = (w: Transfer["fromWarehouse"]) => `${w.name}${w.branch ? ` (${w.branch.name})` : ""}`;

  return (
    <div>
      <PageHeader title="Transfer / Permintaan Barang" subtitle="Permintaan cabang → pusat · pengiriman antar-gudang dengan Barang Dalam Perjalanan"
        action={<Button onClick={() => { setError(""); setOpen(true); }}>+ Permintaan Barang</Button>} />

      <Card>
        {transfers.isLoading ? <div className="p-8 text-center text-slate-400">Memuat...</div> : !transfers.data?.length ? <Empty msg="Belum ada permintaan transfer" /> : (
          <Table head={["Nomor", "Dari (Pusat)", "Ke (Cabang)", "Nilai (HPP)", "Status", "Aksi", ""]}>
            {transfers.data.map((t) => (
              <tr key={t.id} className="hover:bg-slate-50">
                <td className="px-4 py-3 font-medium">{t.number}</td>
                <td className="px-4 py-3 text-slate-600">{wh(t.fromWarehouse)}</td>
                <td className="px-4 py-3 text-slate-600">{wh(t.toWarehouse)}</td>
                <td className="px-4 py-3">{fmtIDR(t.totalCost)}</td>
                <td className="px-4 py-3"><Badge s={t.status} /></td>
                <td className="px-4 py-3 whitespace-nowrap">
                  {t.status === "REQUESTED" && <>
                    <Button variant="primary" onClick={() => act.mutate({ id: t.id, action: "approve" })}>Setujui</Button>
                    <Button variant="ghost" onClick={() => act.mutate({ id: t.id, action: "reject" })}>Tolak</Button>
                  </>}
                  {t.status === "APPROVED" && <Button variant="primary" onClick={() => act.mutate({ id: t.id, action: "dispatch" })}>Kirim</Button>}
                  {t.status === "IN_TRANSIT" && <Button variant="primary" onClick={() => act.mutate({ id: t.id, action: "receive" })}>Terima di Cabang</Button>}
                </td>
                <td className="px-4 py-3 text-right"><Button variant="ghost" onClick={() => setDetailId(t.id)}>Detail</Button></td>
              </tr>
            ))}
          </Table>
        )}
      </Card>

      {open && (
        <Modal title="Permintaan Barang Baru" onClose={() => setOpen(false)}>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Dari Gudang (Pusat) *">
                <Select value={from} onChange={(e) => setFrom(e.target.value)}>
                  <option value="">— pilih —</option>
                  {warehouses.map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}
                </Select>
              </Field>
              <Field label="Ke Gudang (Cabang) *">
                <Select value={to} onChange={(e) => setTo(e.target.value)}>
                  <option value="">— pilih —</option>
                  {warehouses.map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}
                </Select>
              </Field>
            </div>
            <div className="space-y-2">
              <div className="text-xs font-medium text-slate-600">Item diminta</div>
              {lines.map((l, i) => (
                <div key={i} className="flex gap-2 items-center">
                  <Select className="flex-1" value={l.productId} onChange={(e) => setLines(lines.map((x, idx) => idx === i ? { ...x, productId: e.target.value } : x))}>
                    <option value="">— produk —</option>
                    {products.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </Select>
                  <Input className="w-20" type="number" value={l.qty} onChange={(e) => setLines(lines.map((x, idx) => idx === i ? { ...x, qty: Number(e.target.value) } : x))} />
                  <UomSelect productId={l.productId} value={l.uomId ?? ""} onChange={(u) => setLines(lines.map((x, idx) => idx === i ? { ...x, uomId: u } : x))} className="w-24" />
                  <button onClick={() => setLines(lines.filter((_, idx) => idx !== i))} className="text-red-400 hover:text-red-600 px-1">×</button>
                </div>
              ))}
              <Button variant="secondary" onClick={() => setLines([...lines, { productId: "", qty: 1 }])}>+ Baris</Button>
            </div>
            <Field label="Catatan"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="cth: replenishment stok cabang" /></Field>
            {error && <div className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</div>}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setOpen(false)}>Batal</Button>
              <Button disabled={create.isPending || !from || !to} onClick={() => create.mutate()}>Ajukan</Button>
            </div>
          </div>
        </Modal>
      )}

      {detailId && detail.data && (
        <Modal title={`Transfer ${detail.data.number}`} onClose={() => setDetailId(null)}>
          <div className="space-y-3">
            <div className="bg-slate-50 rounded-lg p-3 text-sm grid grid-cols-2 gap-x-4 gap-y-1">
              <span className="text-slate-500">Dari</span><span className="text-right">{wh(detail.data.fromWarehouse)}</span>
              <span className="text-slate-500">Ke</span><span className="text-right">{wh(detail.data.toWarehouse)}</span>
              <span className="text-slate-500">Status</span><span className="text-right"><Badge s={detail.data.status} /></span>
              <span className="text-slate-500">Dikirim</span><span className="text-right">{detail.data.dispatchedAt ? fmtDate(detail.data.dispatchedAt) : "-"}</span>
              <span className="text-slate-500">Diterima</span><span className="text-right">{detail.data.receivedAt ? fmtDate(detail.data.receivedAt) : "-"}</span>
            </div>
            <Table head={["SKU", "Produk", "Qty", "HPP", "Subtotal"]}>
              {detail.data.items?.map((it) => (
                <tr key={it.id}>
                  <td className="px-4 py-2 font-medium">{it.product.sku}</td>
                  <td className="px-4 py-2">{it.product.name}</td>
                  <td className="px-4 py-2">{Number(it.qty)}</td>
                  <td className="px-4 py-2">{fmtIDR(it.cost)}</td>
                  <td className="px-4 py-2">{fmtIDR(it.subtotal)}</td>
                </tr>
              ))}
            </Table>
            <div className="text-xs bg-blue-50 text-blue-800 rounded-lg px-3 py-2 space-y-1">
              <div className="font-semibold">Pencatatan akuntansi (nilai {fmtIDR(detail.data.totalCost)}):</div>
              <div>• <b>Saat dikirim (pusat):</b> Dr Persediaan Dalam Perjalanan, Cr Persediaan — stok pusat berkurang.</div>
              <div>• <b>Selama di jalan:</b> tercatat sebagai aset <b>Persediaan Dalam Perjalanan</b> (belum jadi stok cabang).</div>
              <div>• <b>Saat diterima (cabang):</b> Dr Persediaan (cabang), Cr Persediaan Dalam Perjalanan.</div>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
