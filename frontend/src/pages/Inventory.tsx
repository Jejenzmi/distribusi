import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap, apiError } from "../lib/api";
import { Button, Card, Empty, Field, Input, Modal, PageHeader, Table, Badge, fmtNum, fmtDate } from "../components/ui";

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
  const [qty, setQty] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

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
                  <td className="px-4 py-3 text-right">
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
    </div>
  );
}
