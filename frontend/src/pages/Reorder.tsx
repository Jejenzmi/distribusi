import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap, apiError } from "../lib/api";
import { useOptions } from "../components/CrudPage";
import { Button, Card, Empty, Field, Modal, PageHeader, Select, Table, Badge, fmtNum } from "../components/ui";
import { useAuth } from "../store/auth";

export default function Reorder() {
  const qc = useQueryClient();
  const isAdmin = useAuth((s) => s.user?.role === "admin");
  const [tab, setTab] = useState<"reorder" | "pr">("reorder");
  const warehouses = useOptions("/master/warehouses", "warehouses", (w) => ({ value: w.id, label: `${w.code} — ${w.name}` }));
  const vendors = useOptions("/master/vendors", "vendors", (v) => ({ value: v.id, label: v.name }));

  const reorder = useQuery({ queryKey: ["reorder"], queryFn: () => unwrap<any[]>(api.get("/purchasing/requisitions/reorder")), enabled: tab === "reorder" });
  const prs = useQuery({ queryKey: ["requisitions"], queryFn: () => unwrap<any[]>(api.get("/purchasing/requisitions")), enabled: tab === "pr" });

  const [sel, setSel] = useState<Record<string, number>>({}); // productId -> qty
  const [whId, setWhId] = useState("");
  const [convId, setConvId] = useState<string | null>(null);
  const [convVendor, setConvVendor] = useState("");

  const createPR = useMutation({
    mutationFn: () => unwrap(api.post("/purchasing/requisitions", { warehouseId: whId, items: Object.entries(sel).map(([productId, qty]) => ({ productId, qty })) })),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["requisitions"] }); setSel({}); alert("Permintaan Pembelian (PR) dibuat. Menunggu persetujuan atasan."); setTab("pr"); },
    onError: (e) => alert(apiError(e)),
  });
  const act = useMutation({
    mutationFn: ({ id, action, body }: { id: string; action: string; body?: any }) => unwrap(api.post(`/purchasing/requisitions/${id}/${action}`, body ?? {})),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["requisitions"] }); setConvId(null); setConvVendor(""); },
    onError: (e) => alert(apiError(e)),
  });

  return (
    <div>
      <PageHeader title="Reorder & Permintaan Pembelian" subtitle="Saran beli otomatis saat stok ≤ Min Stok (ROP) → PR → disetujui atasan → PO" />
      <div className="flex gap-2 mb-4">
        <Button variant={tab === "reorder" ? "primary" : "secondary"} onClick={() => setTab("reorder")}>📉 Saran Reorder</Button>
        <Button variant={tab === "pr" ? "primary" : "secondary"} onClick={() => setTab("pr")}>📋 Permintaan Pembelian (PR)</Button>
      </div>

      {tab === "reorder" && (
        <Card>
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
            <span className="text-sm text-slate-500">Produk dengan stok ≤ titik pesan ulang (ROP)</span>
            <div className="flex items-center gap-2">
              <Select value={whId} onChange={(e) => setWhId(e.target.value)} className="w-48"><option value="">Gudang tujuan...</option>{warehouses.map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}</Select>
              <Button disabled={!whId || Object.keys(sel).length === 0 || createPR.isPending} onClick={() => createPR.mutate()}>Buat PR ({Object.keys(sel).length})</Button>
            </div>
          </div>
          {reorder.isLoading ? <div className="p-8 text-center text-slate-400">Memuat...</div> : !reorder.data?.length ? <Empty msg="Semua stok di atas titik pesan ulang ✓" /> : (
            <Table head={["✓", "Produk", "Stok", "ROP", "Saran Beli", "Prinsipal"]}>
              {reorder.data.map((r) => (
                <tr key={r.productId} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5"><input type="checkbox" checked={r.productId in sel} onChange={(e) => { const s = { ...sel }; if (e.target.checked) s[r.productId] = r.suggestedQty; else delete s[r.productId]; setSel(s); }} /></td>
                  <td className="px-4 py-2.5">{r.name} <span className="text-xs text-slate-400">{r.sku}</span></td>
                  <td className="px-4 py-2.5 text-rose-600 font-medium">{fmtNum(r.currentStock)} {r.uom}</td>
                  <td className="px-4 py-2.5 text-slate-500">{fmtNum(r.minStock)}</td>
                  <td className="px-4 py-2.5">
                    <input type="number" value={sel[r.productId] ?? r.suggestedQty} disabled={!(r.productId in sel)} onChange={(e) => setSel({ ...sel, [r.productId]: Number(e.target.value) })} className="w-24 px-2 py-1 rounded-lg border-2 border-slate-200 text-sm disabled:bg-slate-50" />
                  </td>
                  <td className="px-4 py-2.5 text-slate-500">{r.principal ?? "-"}</td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
      )}

      {tab === "pr" && (
        <Card>
          {prs.isLoading ? <div className="p-8 text-center text-slate-400">Memuat...</div> : !prs.data?.length ? <Empty msg="Belum ada PR" /> : (
            <Table head={["Nomor", "Item", "Status", ""]}>
              {prs.data.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-medium">{p.number}</td>
                  <td className="px-4 py-3 text-slate-600">{p.items.map((it: any) => `${it.product.name} (${fmtNum(it.qty)})`).join(", ")}</td>
                  <td className="px-4 py-3"><Badge value={p.status === "CONVERTED" ? "INVOICED" : p.status === "APPROVED" ? "CONFIRMED" : p.status === "REJECTED" ? "CANCELLED" : "PARTIAL"} /> <span className="text-xs text-slate-500">{p.status}</span></td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    {p.status === "PENDING" && isAdmin && <>
                      <Button variant="primary" onClick={() => act.mutate({ id: p.id, action: "approve" })}>✓ Setujui</Button>
                      <Button variant="ghost" onClick={() => { const note = prompt("Alasan tolak:") ?? ""; act.mutate({ id: p.id, action: "reject", body: { note } }); }}>Tolak</Button>
                    </>}
                    {p.status === "PENDING" && !isAdmin && <span className="text-xs text-amber-600">menunggu atasan</span>}
                    {p.status === "APPROVED" && <Button variant="primary" onClick={() => { setConvId(p.id); setConvVendor(""); }}>→ Jadikan PO</Button>}
                  </td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
      )}

      {convId && (
        <Modal title="Jadikan Purchase Order" onClose={() => setConvId(null)}>
          <div className="space-y-3">
            <Field label="Vendor / Prinsipal *"><Select value={convVendor} onChange={(e) => setConvVendor(e.target.value)}><option value="">— pilih —</option>{vendors.map((v) => <option key={v.value} value={v.value}>{v.label}</option>)}</Select></Field>
            <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setConvId(null)}>Batal</Button><Button disabled={!convVendor || act.isPending} onClick={() => act.mutate({ id: convId, action: "convert", body: { vendorId: convVendor } })}>Buat PO</Button></div>
          </div>
        </Modal>
      )}
    </div>
  );
}
