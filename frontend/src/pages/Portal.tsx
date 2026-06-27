import { useState } from "react";
import axios from "axios";
import { useQuery } from "@tanstack/react-query";
import { portalApi, portalUnwrap, getPortalToken, setPortalToken, clearPortalToken } from "../lib/portalApi";
import { Button, Card, Empty, Input, Table, Badge, fmtIDR, fmtDate } from "../components/ui";

export default function Portal() {
  const [token, setTok] = useState<string | null>(getPortalToken());
  if (!token) return <PortalLogin onSuccess={(t) => { setPortalToken(t); setTok(t); }} />;
  return <PortalDashboard onLogout={() => { clearPortalToken(); setTok(null); }} />;
}

function PortalLogin({ onSuccess }: { onSuccess: (token: string) => void }) {
  const [username, setUsername] = useState("apotek");
  const [password, setPassword] = useState("portal123");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(""); setLoading(true);
    try {
      const res = await axios.post("/api/portal/login", { username, password });
      onSuccess(res.data.data.token);
    } catch (err) {
      setError(axios.isAxiosError(err) ? err.response?.data?.error ?? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-emerald-900 to-slate-900 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-8">
        <div className="text-center mb-6">
          <div className="text-2xl font-bold text-slate-800">Portal Mitra</div>
          <div className="text-sm text-slate-500">PT Distriversa Buanamas</div>
        </div>
        <form onSubmit={submit} className="space-y-4">
          <div><label className="text-xs font-medium text-slate-600">Username</label><Input value={username} onChange={(e) => setUsername(e.target.value)} autoFocus /></div>
          <div><label className="text-xs font-medium text-slate-600">Password</label><Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} /></div>
          {error && <div className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</div>}
          <Button type="submit" disabled={loading} className="w-full justify-center">{loading ? "Memproses..." : "Masuk"}</Button>
        </form>
        <div className="mt-5 text-center text-xs text-slate-400">apotek / portal123 (pelanggan) · mitra / portal123 (vendor)</div>
        <div className="mt-3 text-center"><a href="/login" className="text-xs text-emerald-700 hover:underline">← Login Admin</a></div>
      </div>
    </div>
  );
}

interface Summary { partnerType: string; orderCount: number; invoiceCount?: number; billCount?: number; shipmentCount?: number; outstanding: number; loyaltyPoints?: number }

function PortalDashboard({ onLogout }: { onLogout: () => void }) {
  const [tab, setTab] = useState<"pesanan" | "tagihan" | "pengiriman">("pesanan");
  const me = useQuery({ queryKey: ["portal-me"], queryFn: () => portalUnwrap<{ name: string; partnerType: string }>(portalApi.get("/me")) });
  const summary = useQuery({ queryKey: ["portal-summary"], queryFn: () => portalUnwrap<Summary>(portalApi.get("/summary")) });
  const orders = useQuery({ queryKey: ["portal-orders"], queryFn: () => portalUnwrap<any[]>(portalApi.get("/orders")), enabled: tab === "pesanan" });
  const invoices = useQuery({ queryKey: ["portal-invoices"], queryFn: () => portalUnwrap<any[]>(portalApi.get("/invoices")), enabled: tab === "tagihan" });
  const shipments = useQuery({ queryKey: ["portal-shipments"], queryFn: () => portalUnwrap<any[]>(portalApi.get("/shipments")), enabled: tab === "pengiriman" });

  const isCustomer = me.data?.partnerType === "CUSTOMER";

  return (
    <div className="min-h-screen bg-slate-100">
      <header className="bg-emerald-800 text-white px-6 py-4 flex items-center justify-between">
        <div>
          <div className="font-bold text-lg">Portal Mitra</div>
          <div className="text-xs text-emerald-200">{me.data?.name} · {isCustomer ? "Pelanggan" : "Vendor"}</div>
        </div>
        <button onClick={onLogout} className="text-sm text-emerald-100 hover:text-white">Keluar →</button>
      </header>

      <div className="max-w-5xl mx-auto p-6">
        {summary.data && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            <Card className="p-4"><div className="text-xs text-slate-500">{isCustomer ? "Pesanan" : "Purchase Order"}</div><div className="text-2xl font-bold mt-1">{summary.data.orderCount}</div></Card>
            <Card className="p-4"><div className="text-xs text-slate-500">{isCustomer ? "Faktur" : "Tagihan"}</div><div className="text-2xl font-bold mt-1">{summary.data.invoiceCount ?? summary.data.billCount ?? 0}</div></Card>
            <Card className="p-4"><div className="text-xs text-slate-500">{isCustomer ? "Sisa Piutang" : "Sisa Hutang"}</div><div className="text-2xl font-bold mt-1 text-amber-600">{fmtIDR(summary.data.outstanding)}</div></Card>
            {isCustomer
              ? <Card className="p-4"><div className="text-xs text-slate-500">Poin Loyalty</div><div className="text-2xl font-bold mt-1 text-emerald-600">{summary.data.loyaltyPoints ?? 0}</div></Card>
              : <Card className="p-4"><div className="text-xs text-slate-500">Pengiriman</div><div className="text-2xl font-bold mt-1">-</div></Card>}
          </div>
        )}

        <div className="flex gap-2 mb-4">
          <Button variant={tab === "pesanan" ? "primary" : "secondary"} onClick={() => setTab("pesanan")}>{isCustomer ? "Pesanan" : "Purchase Order"}</Button>
          <Button variant={tab === "tagihan" ? "primary" : "secondary"} onClick={() => setTab("tagihan")}>{isCustomer ? "Faktur" : "Tagihan"}</Button>
          {isCustomer && <Button variant={tab === "pengiriman" ? "primary" : "secondary"} onClick={() => setTab("pengiriman")}>Pengiriman</Button>}
        </div>

        {tab === "pesanan" && (
          <Card>
            {orders.isLoading ? <div className="p-8 text-center text-slate-400">Memuat...</div> : !orders.data?.length ? <Empty /> : (
              <Table head={["Nomor", "Tanggal", "Total", "Status"]}>
                {orders.data.map((o) => (
                  <tr key={o.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium">{o.number}</td>
                    <td className="px-4 py-3 text-slate-500">{fmtDate(o.createdAt)}</td>
                    <td className="px-4 py-3">{fmtIDR(o.total)}</td>
                    <td className="px-4 py-3"><Badge value={o.status} /></td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>
        )}

        {tab === "tagihan" && (
          <Card>
            {invoices.isLoading ? <div className="p-8 text-center text-slate-400">Memuat...</div> : !invoices.data?.length ? <Empty /> : (
              <Table head={["Nomor", "Tanggal", "Jatuh Tempo", "Total", "Terbayar", "Status"]}>
                {invoices.data.map((i) => (
                  <tr key={i.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium">{i.number}</td>
                    <td className="px-4 py-3 text-slate-500">{fmtDate(i.date)}</td>
                    <td className="px-4 py-3 text-slate-500">{i.dueDate ? fmtDate(i.dueDate) : "-"}</td>
                    <td className="px-4 py-3">{fmtIDR(i.total)}</td>
                    <td className="px-4 py-3 text-slate-500">{fmtIDR(i.paidAmount)}</td>
                    <td className="px-4 py-3"><Badge value={i.status} /></td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>
        )}

        {tab === "pengiriman" && (
          <Card>
            {shipments.isLoading ? <div className="p-8 text-center text-slate-400">Memuat...</div> : !shipments.data?.length ? <Empty /> : (
              <Table head={["No. Surat Jalan", "Order", "Status", "Driver"]}>
                {shipments.data.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium">{s.number}</td>
                    <td className="px-4 py-3 text-slate-500">{s.salesOrder?.number}</td>
                    <td className="px-4 py-3"><Badge value={s.status === "DELIVERED" ? "RECEIVED" : s.status === "IN_TRANSIT" ? "CONFIRMED" : "DRAFT"} /></td>
                    <td className="px-4 py-3 text-slate-500">{s.driverName ?? "-"}</td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>
        )}
      </div>
    </div>
  );
}
