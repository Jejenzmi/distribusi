import { useState } from "react";
import axios from "axios";
import { useQuery } from "@tanstack/react-query";
import { portalApi, portalUnwrap, getPortalToken, setPortalToken, clearPortalToken } from "../lib/portalApi";
import { Card, Empty, Table, Badge, fmtIDR, fmtDate } from "../components/ui";
import { AuthShell, AuthInput, AuthButton } from "../components/AuthShell";
import { LogoCompact } from "../components/Logo";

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
    <AuthShell
      badge={<span className="px-3 py-1 rounded-full bg-teal-100 text-teal-700 text-xs font-bold">🤝 PORTAL MITRA</span>}
      title="Selamat Datang, Mitra 👋"
      subtitle="Akses data transaksi Anda"
      footer={
        <>
          <div className="text-center text-xs text-slate-400">apotek / portal123 (pelanggan) · mitra / portal123 (vendor)</div>
          <div className="mt-2 text-center"><a href="/login" className="text-xs font-medium text-teal-700 hover:underline">← Login Admin</a></div>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <div><label className="text-xs font-semibold text-slate-600">Username</label><div className="mt-1"><AuthInput icon="👤" value={username} onChange={(e) => setUsername(e.target.value)} autoFocus /></div></div>
        <div><label className="text-xs font-semibold text-slate-600">Password</label><div className="mt-1"><AuthInput icon="🔒" type="password" value={password} onChange={(e) => setPassword(e.target.value)} /></div></div>
        {error && <div className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-xl px-3 py-2">{error}</div>}
        <AuthButton loading={loading}>{loading ? "Memproses..." : "Masuk →"}</AuthButton>
      </form>
    </AuthShell>
  );
}

interface Summary { partnerType: string; orderCount: number; invoiceCount?: number; billCount?: number; shipmentCount?: number; outstanding: number; loyaltyPoints?: number }

function GCard({ icon, label, value, color }: { icon: string; label: string; value: string; color: string }) {
  return (
    <div className="rounded-2xl p-4 text-white relative overflow-hidden shadow-md" style={{ background: `linear-gradient(135deg, ${color}, ${color}cc)` }}>
      <div className="absolute -right-2 -top-2 text-5xl opacity-20">{icon}</div>
      <div className="text-sm opacity-90">{label}</div>
      <div className="text-2xl font-extrabold mt-1">{value}</div>
    </div>
  );
}

function PortalDashboard({ onLogout }: { onLogout: () => void }) {
  const [tab, setTab] = useState<"pesanan" | "tagihan" | "pengiriman">("pesanan");
  const me = useQuery({ queryKey: ["portal-me"], queryFn: () => portalUnwrap<{ name: string; partnerType: string }>(portalApi.get("/me")) });
  const summary = useQuery({ queryKey: ["portal-summary"], queryFn: () => portalUnwrap<Summary>(portalApi.get("/summary")) });
  const orders = useQuery({ queryKey: ["portal-orders"], queryFn: () => portalUnwrap<any[]>(portalApi.get("/orders")), enabled: tab === "pesanan" });
  const invoices = useQuery({ queryKey: ["portal-invoices"], queryFn: () => portalUnwrap<any[]>(portalApi.get("/invoices")), enabled: tab === "tagihan" });
  const shipments = useQuery({ queryKey: ["portal-shipments"], queryFn: () => portalUnwrap<any[]>(portalApi.get("/shipments")), enabled: tab === "pengiriman" });

  const isCustomer = me.data?.partnerType === "CUSTOMER";
  const s = summary.data;

  const tabBtn = (id: typeof tab, label: string) => (
    <button onClick={() => setTab(id)} className={`px-4 py-2 rounded-xl text-sm font-semibold transition ${tab === id ? "bg-blue-700 text-white shadow" : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"}`}>{label}</button>
  );

  return (
    <div className="min-h-screen bg-slate-100">
      <header className="text-white px-6 py-4 flex items-center justify-between shadow-lg" style={{ background: "linear-gradient(135deg,#0b1f3a,#0e7490)" }}>
        <div className="flex items-center gap-4">
          <LogoCompact />
          <div className="hidden sm:block border-l border-white/20 pl-4">
            <div className="font-semibold">{me.data?.name}</div>
            <div className="text-xs text-white/70">{isCustomer ? "Pelanggan" : "Vendor"} · Portal Mitra</div>
          </div>
        </div>
        <button onClick={onLogout} className="flex items-center gap-2 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-sm font-medium">🚪 Keluar</button>
      </header>

      <div className="max-w-5xl mx-auto p-6 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Halo, {me.data?.name?.split(" ")[0]} 👋</h1>
          <p className="text-slate-500">Pantau pesanan, tagihan, dan pengiriman Anda di sini.</p>
        </div>

        {s && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <GCard icon="🛒" label={isCustomer ? "Pesanan" : "Purchase Order"} value={String(s.orderCount)} color="#2563eb" />
            <GCard icon="🧾" label={isCustomer ? "Faktur" : "Tagihan"} value={String(s.invoiceCount ?? s.billCount ?? 0)} color="#0d9488" />
            <GCard icon="💰" label={isCustomer ? "Sisa Piutang" : "Sisa Hutang"} value={fmtIDR(s.outstanding)} color="#d97706" />
            {isCustomer
              ? <GCard icon="⭐" label="Poin Loyalty" value={String(s.loyaltyPoints ?? 0)} color="#7c3aed" />
              : <GCard icon="🚚" label="Pengiriman" value={String(s.shipmentCount ?? 0)} color="#9333ea" />}
          </div>
        )}

        <div className="flex gap-2">
          {tabBtn("pesanan", isCustomer ? "🛒 Pesanan" : "🛒 Purchase Order")}
          {tabBtn("tagihan", isCustomer ? "🧾 Faktur" : "🧾 Tagihan")}
          {isCustomer && tabBtn("pengiriman", "🚚 Pengiriman")}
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
                {shipments.data.map((sh) => (
                  <tr key={sh.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium">{sh.number}</td>
                    <td className="px-4 py-3 text-slate-500">{sh.salesOrder?.number}</td>
                    <td className="px-4 py-3"><Badge value={sh.status === "DELIVERED" ? "RECEIVED" : sh.status === "IN_TRANSIT" ? "CONFIRMED" : "DRAFT"} /></td>
                    <td className="px-4 py-3 text-slate-500">{sh.driverName ?? "-"}</td>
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
