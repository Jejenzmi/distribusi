import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap, apiError } from "../lib/api";
import { Button, Card, Empty, Field, Input, Modal, PageHeader, Table, Badge, fmtNum, fmtIDR, fmtDate } from "../components/ui";

interface StockRow {
  id: string;
  qty: string;
  low: boolean;
  product: { id: string; sku: string; name: string; minStock: string; uom?: { code: string } };
  warehouse: { id: string; name: string };
}
interface Movement {
  id: string;
  type: string;
  qty: string;
  balanceAfter: string;
  note?: string;
  createdAt: string;
  product: { name: string };
  warehouse: { name: string };
}

export default function Inventory() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<"stock" | "movements">("stock");
  const [adjust, setAdjust] = useState<StockRow | null>(null);
  const [cardFor, setCardFor] = useState<StockRow | null>(null);
  const [qty, setQty] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  const card = useQuery({
    queryKey: ["stock-card", cardFor?.product.id, cardFor?.warehouse.id],
    queryFn: () => unwrap<any>(api.get(`/inventory/stock-card?productId=${cardFor!.product.id}&warehouseId=${cardFor!.warehouse.id}`)),
    enabled: !!cardFor,
  });

  const stock = useQuery({ queryKey: ["stock"], queryFn: () => unwrap<StockRow[]>(api.get("/inventory/stock")) });
  const movements = useQuery({
    queryKey: ["movements"],
    queryFn: () => unwrap<Movement[]>(api.get("/inventory/movements")),
    enabled: tab === "movements",
  });

  const doAdjust = useMutation({
    mutationFn: () =>
      unwrap(api.post("/inventory/adjust", { productId: adjust!.product.id, warehouseId: adjust!.warehouse.id, qty: Number(qty), note })),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["stock"] });
      qc.invalidateQueries({ queryKey: ["movements"] });
      setAdjust(null);
      setQty("");
      setNote("");
      setError("");
    },
    onError: (e) => setError(apiError(e)),
  });

  return (
    <div>
      <PageHeader title="Inventori" subtitle="Saldo stok & kartu mutasi" />

      <div className="flex gap-2 mb-4">
        <Button variant={tab === "stock" ? "primary" : "secondary"} onClick={() => setTab("stock")}>Saldo Stok</Button>
        <Button variant={tab === "movements" ? "primary" : "secondary"} onClick={() => setTab("movements")}>Kartu Stok</Button>
      </div>

      {tab === "stock" && (
        <Card>
          {stock.isLoading ? (
            <div className="p-8 text-center text-slate-400">Memuat...</div>
          ) : !stock.data?.length ? (
            <Empty />
          ) : (
            <Table head={["SKU", "Produk", "Gudang", "Qty", "Status", ""]}>
              {stock.data.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-medium">{r.product.sku}</td>
                  <td className="px-4 py-3">{r.product.name}</td>
                  <td className="px-4 py-3 text-slate-500">{r.warehouse.name}</td>
                  <td className="px-4 py-3 font-medium">{fmtNum(r.qty)} {r.product.uom?.code ?? ""}</td>
                  <td className="px-4 py-3">{r.low ? <Badge value="UNPAID" /> : <span className="text-green-600 text-xs">Aman</span>}</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <Button variant="secondary" onClick={() => setCardFor(r)}>📋 Kartu Stok</Button>
                    <Button variant="ghost" onClick={() => { setAdjust(r); setError(""); }}>Adjust</Button>
                  </td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
      )}

      {tab === "movements" && (
        <Card>
          {movements.isLoading ? (
            <div className="p-8 text-center text-slate-400">Memuat...</div>
          ) : !movements.data?.length ? (
            <Empty />
          ) : (
            <Table head={["Tanggal", "Produk", "Gudang", "Tipe", "Qty", "Saldo", "Catatan"]}>
              {movements.data.map((m) => (
                <tr key={m.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 text-slate-500">{fmtDate(m.createdAt)}</td>
                  <td className="px-4 py-3">{m.product.name}</td>
                  <td className="px-4 py-3 text-slate-500">{m.warehouse.name}</td>
                  <td className="px-4 py-3"><Badge value={m.type === "IN" ? "RECEIVED" : m.type === "OUT" ? "CANCELLED" : "DRAFT"} /></td>
                  <td className={`px-4 py-3 font-medium ${Number(m.qty) >= 0 ? "text-green-600" : "text-red-600"}`}>{Number(m.qty) >= 0 ? "+" : ""}{fmtNum(m.qty)}</td>
                  <td className="px-4 py-3">{fmtNum(m.balanceAfter)}</td>
                  <td className="px-4 py-3 text-slate-400">{m.note ?? "-"}</td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
      )}

      {adjust && (
        <Modal title={`Adjust Stok — ${adjust.product.name}`} onClose={() => setAdjust(null)}>
          <div className="space-y-3">
            <p className="text-sm text-slate-500">Saldo saat ini: <b>{fmtNum(adjust.qty)}</b> di {adjust.warehouse.name}</p>
            <Field label="Qty Penyesuaian (+ menambah, − mengurangi)">
              <Input type="number" step="any" value={qty} onChange={(e) => setQty(e.target.value)} placeholder="cth: 50 atau -10" />
            </Field>
            <Field label="Catatan">
              <Input value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
            {error && <div className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</div>}
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="secondary" onClick={() => setAdjust(null)}>Batal</Button>
              <Button disabled={doAdjust.isPending || !qty} onClick={() => doAdjust.mutate()}>Simpan</Button>
            </div>
          </div>
        </Modal>
      )}

      {cardFor && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={() => setCardFor(null)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 sticky top-0 bg-white rounded-t-2xl">
              <div>
                <h2 className="font-bold text-slate-800">📋 Kartu Stok — {cardFor.product.name}</h2>
                <p className="text-xs text-slate-500">{cardFor.product.sku} · {cardFor.warehouse.name}</p>
              </div>
              <button onClick={() => setCardFor(null)} className="text-slate-400 hover:text-slate-700 text-xl leading-none">×</button>
            </div>

            {card.isLoading || !card.data ? (
              <div className="p-10 text-center text-slate-400">Memuat...</div>
            ) : (
              <div className="p-6 space-y-6">
                {/* Ringkasan valuasi */}
                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-xl bg-blue-50 p-3"><div className="text-xs text-slate-500">Saldo Qty</div><div className="text-lg font-bold text-blue-700">{fmtNum(card.data.summary.totalQty)}</div></div>
                  <div className="rounded-xl bg-teal-50 p-3"><div className="text-xs text-slate-500">Nilai Persediaan</div><div className="text-lg font-bold text-teal-700">{fmtIDR(card.data.summary.totalValue)}</div></div>
                  <div className="rounded-xl bg-amber-50 p-3"><div className="text-xs text-slate-500">Rata-rata HPP/unit</div><div className="text-lg font-bold text-amber-700">{fmtIDR(card.data.summary.avgCost)}</div></div>
                </div>

                {/* Lapisan biaya aktif (FIFO/LIFO) */}
                <div>
                  <h3 className="text-sm font-bold text-slate-700 mb-2">Lapisan Biaya Aktif (urut masuk — FIFO atas → bawah)</h3>
                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <Table head={["#", "Tanggal", "Sumber", "Qty Sisa", "HPP/unit", "Nilai"]}>
                      {card.data.layers.length === 0 ? (
                        <tr><td colSpan={6} className="px-4 py-4 text-center text-slate-400">Tidak ada lapisan (stok kosong)</td></tr>
                      ) : card.data.layers.map((l: any) => (
                        <tr key={l.seq} className="hover:bg-slate-50">
                          <td className="px-4 py-2.5 text-slate-400">{l.seq}</td>
                          <td className="px-4 py-2.5 text-slate-500">{fmtDate(l.date)}</td>
                          <td className="px-4 py-2.5"><Badge value={l.ref ?? "-"} /></td>
                          <td className="px-4 py-2.5 font-medium">{fmtNum(l.qty)}</td>
                          <td className="px-4 py-2.5">{fmtIDR(l.unitCost)}</td>
                          <td className="px-4 py-2.5 font-semibold">{fmtIDR(l.value)}</td>
                        </tr>
                      ))}
                    </Table>
                  </div>
                </div>

                {/* Pergerakan stok & nilai HPP */}
                <div>
                  <h3 className="text-sm font-bold text-slate-700 mb-2">Pergerakan Stok & Nilai (HPP)</h3>
                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <Table head={["Tanggal", "Keterangan", "Masuk", "Keluar", "Nilai", "Saldo Qty", "Saldo Nilai"]}>
                      {card.data.movements.map((m: any, i: number) => (
                        <tr key={i} className="hover:bg-slate-50">
                          <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap">{fmtDate(m.date)}</td>
                          <td className="px-4 py-2.5 text-slate-600">{m.note ?? m.type}</td>
                          <td className="px-4 py-2.5 text-green-600">{m.inQty ? "+" + fmtNum(m.inQty) : ""}</td>
                          <td className="px-4 py-2.5 text-red-600">{m.outQty ? "−" + fmtNum(m.outQty) : ""}</td>
                          <td className="px-4 py-2.5 text-slate-600">{m.value != null ? fmtIDR(m.value) : "-"}</td>
                          <td className="px-4 py-2.5 font-medium">{fmtNum(m.balanceQty)}</td>
                          <td className="px-4 py-2.5 text-slate-500">{m.balanceValue != null ? fmtIDR(m.balanceValue) : "-"}</td>
                        </tr>
                      ))}
                    </Table>
                  </div>
                  <p className="text-xs text-slate-400 mt-2">Nilai HPP keluar dihitung sesuai metode persediaan aktif (FIFO/LIFO/AVERAGE). Lapisan tanpa nilai = data lama sebelum fitur kartu biaya.</p>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
