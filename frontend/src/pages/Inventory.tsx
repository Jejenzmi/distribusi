import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap, apiError } from "../lib/api";
import { Button, Card, Empty, Field, Input, Modal, PageHeader, Table, Badge, fmtNum, fmtIDR, fmtDate } from "../components/ui";
import { printStockCard, printValuation, downloadCSV } from "../lib/printReports";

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
  const [tab, setTab] = useState<"stock" | "movements" | "valuation" | "expiry">("stock");
  const [adjust, setAdjust] = useState<StockRow | null>(null);
  const [cardFor, setCardFor] = useState<StockRow | null>(null);
  const [qty, setQty] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [scanCode, setScanCode] = useState("");
  const [scanErr, setScanErr] = useState("");

  const card = useQuery({
    queryKey: ["stock-card", cardFor?.product.id, cardFor?.warehouse.id],
    queryFn: () => unwrap<any>(api.get(`/inventory/stock-card?productId=${cardFor!.product.id}&warehouseId=${cardFor!.warehouse.id}`)),
    enabled: !!cardFor,
  });
  const company = useQuery({ queryKey: ["settings"], queryFn: () => unwrap<any>(api.get("/settings")) });
  const valuation = useQuery({ queryKey: ["valuation"], queryFn: () => unwrap<any>(api.get("/inventory/valuation")), enabled: tab === "valuation" });
  const expiry = useQuery({ queryKey: ["expiring"], queryFn: () => unwrap<any>(api.get("/inventory/expiring?days=120")), enabled: tab === "expiry" });
  const writeOff = useMutation({
    mutationFn: (layerId?: string) => unwrap(api.post("/inventory/write-off-expired", layerId ? { layerId } : {})),
    onSuccess: (r: any) => { qc.invalidateQueries({ queryKey: ["expiring"] }); qc.invalidateQueries({ queryKey: ["stock"] }); alert(`Write-off ${r.count} batch (Rp ${Number(r.totalValue).toLocaleString("id-ID")}) — jurnal kerugian diposting.`); },
    onError: (e) => alert(apiError(e)),
  });

  function exportCardCSV(c: any) {
    const rows: (string | number)[][] = [];
    rows.push(["LAPISAN BIAYA AKTIF"]);
    rows.push(["#", "Tanggal", "Sumber", "Qty Sisa", "HPP/unit", "Nilai"]);
    c.layers.forEach((l: any) => rows.push([l.seq, fmtDate(l.date), l.ref ?? "-", l.qty, l.unitCost, l.value]));
    rows.push([]);
    rows.push(["PERGERAKAN STOK & NILAI"]);
    rows.push(["Tanggal", "Keterangan", "Masuk", "Keluar", "Nilai HPP", "Saldo Qty", "Saldo Nilai"]);
    c.movements.forEach((m: any) => rows.push([fmtDate(m.date), m.note ?? m.type, m.inQty ?? "", m.outQty ?? "", m.value ?? "", m.balanceQty, m.balanceValue ?? ""]));
    downloadCSV(`kartu-stok-${c.product.sku}.csv`, [], rows as any);
  }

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

  async function scan(code: string) {
    const c = code.trim();
    if (!c) return;
    setScanErr("");
    try {
      const p = await unwrap<any>(api.get(`/master/products/by-barcode/${encodeURIComponent(c)}`));
      const wh = p.stock?.find((s: any) => Number(s.qty) > 0) ?? p.stock?.[0];
      if (wh) {
        setCardFor({ id: wh.id, qty: wh.qty, low: false, product: { id: p.id, sku: p.sku, name: p.name, minStock: p.minStock, uom: p.uom }, warehouse: { id: wh.warehouseId, name: wh.warehouse?.name } } as any);
      } else {
        setScanErr(`${p.name} (${p.sku}) ditemukan, tapi belum ada stok di gudang manapun.`);
      }
      setScanCode("");
    } catch (e) {
      setScanErr(apiError(e));
    }
  }

  return (
    <div>
      <PageHeader title="Inventori" subtitle="Saldo stok · kartu mutasi · scan barcode" />

      <Card className="p-3 mb-4 flex items-center gap-3">
        <span className="text-2xl pl-1">📷</span>
        <input
          autoFocus value={scanCode} onChange={(e) => setScanCode(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") scan(scanCode); }}
          placeholder="Scan / ketik barcode atau SKU produk lalu Enter…"
          className="flex-1 px-3.5 py-2.5 rounded-xl border-2 border-slate-200 text-sm focus:outline-none focus:ring-4 focus:ring-teal-500/10 focus:border-teal-500"
        />
        <Button onClick={() => scan(scanCode)}>Cari</Button>
      </Card>
      {scanErr && <div className="mb-4 text-sm bg-amber-50 border border-amber-200 text-amber-800 rounded-xl px-4 py-2">{scanErr}</div>}

      <div className="flex gap-2 mb-4">
        <Button variant={tab === "stock" ? "primary" : "secondary"} onClick={() => setTab("stock")}>Saldo Stok</Button>
        <Button variant={tab === "movements" ? "primary" : "secondary"} onClick={() => setTab("movements")}>Kartu Stok</Button>
        <Button variant={tab === "valuation" ? "primary" : "secondary"} onClick={() => setTab("valuation")}>💰 Nilai Persediaan</Button>
        <Button variant={tab === "expiry" ? "primary" : "secondary"} onClick={() => setTab("expiry")}>⏳ Kadaluarsa</Button>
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

      {tab === "expiry" && (
        <Card>
          {expiry.isLoading || !expiry.data ? <div className="p-8 text-center text-slate-400">Memuat...</div> : (
            <>
              <div className="px-4 py-3 bg-rose-50 flex items-center gap-4 text-sm">
                <span className="font-bold text-rose-700">⚠ {expiry.data.expired} batch KADALUARSA (Rp {fmtNum(Math.round(expiry.data.expiredValue))})</span>
                <span className="text-amber-700">{expiry.data.critical} kritis (≤30 hari)</span>
                <span className="text-slate-500">batch ≤120 hari</span>
                {expiry.data.expired > 0 && <Button variant="danger" className="ml-auto" disabled={writeOff.isPending} onClick={() => { if (confirm(`Write-off SEMUA ${expiry.data.expired} batch kadaluarsa? Stok dikeluarkan & kerugian dijurnal.`)) writeOff.mutate(undefined); }}>🗑️ Write-off Semua Expired</Button>}
              </div>
              {!expiry.data.rows.length ? <Empty msg="Tidak ada batch mendekati kadaluarsa" /> : (
                <Table head={["Produk", "SKU", "Gudang", "No. Batch", "Kadaluarsa", "Qty", "Sisa Hari", "Status", ""]}>
                  {expiry.data.rows.map((r: any) => (
                    <tr key={r.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5">{r.product}</td>
                      <td className="px-4 py-2.5 text-slate-500">{r.sku}</td>
                      <td className="px-4 py-2.5 text-slate-500">{r.warehouse}</td>
                      <td className="px-4 py-2.5 font-mono">{r.batchNo}</td>
                      <td className="px-4 py-2.5">{fmtDate(r.expiryDate)}</td>
                      <td className="px-4 py-2.5 font-medium">{fmtNum(r.qty)}</td>
                      <td className="px-4 py-2.5">{r.daysToExpiry < 0 ? `${-r.daysToExpiry} hr lewat` : `${r.daysToExpiry} hr`}</td>
                      <td className="px-4 py-2.5">
                        <span className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold ${r.level === "EXPIRED" ? "bg-red-100 text-red-700" : r.level === "CRITICAL" ? "bg-amber-100 text-amber-700" : "bg-slate-100 text-slate-600"}`}>{r.level}</span>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {r.level === "EXPIRED" && <Button variant="ghost" disabled={writeOff.isPending} onClick={() => { if (confirm(`Write-off batch ${r.batchNo}?`)) writeOff.mutate(r.id); }}>Write-off</Button>}
                      </td>
                    </tr>
                  ))}
                </Table>
              )}
            </>
          )}
        </Card>
      )}

      {tab === "valuation" && (
        <Card>
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
            <div>
              <div className="font-bold text-slate-700">Laporan Nilai Persediaan</div>
              <div className="text-xs text-slate-500">Valuasi perpetual semua produk — untuk lampiran neraca</div>
            </div>
            <div className="flex gap-2">
              {valuation.data && <Button variant="secondary" onClick={() => printValuation(valuation.data, company.data)}>🖨️ PDF</Button>}
              {valuation.data && <Button variant="secondary" onClick={() => downloadCSV(`nilai-persediaan.csv`, ["No", "SKU", "Produk", "Qty", "Satuan", "HPP/unit", "Nilai"], valuation.data.rows.map((r: any, i: number) => [i + 1, r.sku, r.name, r.qty, r.uom, Math.round(r.avgCost), Math.round(r.value)]))}>📊 Excel</Button>}
            </div>
          </div>
          {valuation.isLoading || !valuation.data ? (
            <div className="p-8 text-center text-slate-400">Memuat...</div>
          ) : (
            <>
              <div className="px-4 py-3 bg-teal-50 flex items-center justify-between">
                <span className="text-sm text-slate-600">Total {valuation.data.productCount} produk</span>
                <span className="text-lg font-extrabold text-teal-700">Total Nilai: {fmtIDR(valuation.data.grandTotal)}</span>
              </div>
              <Table head={["#", "SKU", "Produk", "Qty", "HPP/unit", "Nilai"]}>
                {valuation.data.rows.map((r: any, i: number) => (
                  <tr key={r.sku} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 text-slate-400">{i + 1}</td>
                    <td className="px-4 py-2.5 font-medium">{r.sku}</td>
                    <td className="px-4 py-2.5">{r.name}</td>
                    <td className="px-4 py-2.5">{fmtNum(r.qty)} {r.uom}</td>
                    <td className="px-4 py-2.5">{fmtIDR(r.avgCost)}</td>
                    <td className="px-4 py-2.5 font-semibold">{fmtIDR(r.value)}</td>
                  </tr>
                ))}
              </Table>
            </>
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
              <div className="flex items-center gap-2">
                {card.data && <Button variant="secondary" onClick={() => printStockCard(card.data, company.data)}>🖨️ PDF</Button>}
                {card.data && <Button variant="secondary" onClick={() => exportCardCSV(card.data)}>📊 Excel</Button>}
                <button onClick={() => setCardFor(null)} className="text-slate-400 hover:text-slate-700 text-2xl leading-none ml-1">×</button>
              </div>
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
