import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap, apiError } from "../lib/api";
import { useOptions } from "../components/CrudPage";
import { Button, Card, Empty, Field, Input, Modal, PageHeader, Select, Table, Badge, fmtDate } from "../components/ui";
import { OutletMap } from "../components/OutletMap";

const today = () => new Date().toISOString().slice(0, 10);
const PURPOSES = [["KANVASING", "Kanvasing"], ["TAKING_ORDER", "Taking Order"], ["COLLECTION", "Penagihan"], ["SURVEY", "Survei"]];

export default function JourneyPlan() {
  const qc = useQueryClient();
  const salesmen = useOptions("/sfa/salesmen", "salesmen", (s) => ({ value: s.id, label: `${s.code} — ${s.name}` }));
  const [date, setDate] = useState(today());
  const [salesmanFilter, setSalesmanFilter] = useState("");

  const plans = useQuery({ queryKey: ["plans", date, salesmanFilter], queryFn: () => unwrap<any[]>(api.get(`/sfa/plans?date=${date}${salesmanFilter ? `&salesmanId=${salesmanFilter}` : ""}`)) });
  const compliance = useQuery({ queryKey: ["compliance", date], queryFn: () => unwrap<any>(api.get(`/sfa/plans/compliance?date=${date}`)) });

  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"list" | "map">("list");

  const mapPoints = (plans.data ?? [])
    .filter((p) => p.customer?.lat != null && p.customer?.lng != null)
    .map((p) => ({ lat: p.customer.lat, lng: p.customer.lng, label: `${p.salesman?.name} → ${p.customer?.name} (${p.status})`, done: p.status === "DONE" }));

  return (
    <div>
      <PageHeader title="Rencana Kunjungan (Journey Plan)" subtitle="SPV/Team Leader menjadwalkan kunjungan salesman ke outlet — check-in/out divalidasi radius GPS" action={<Button onClick={() => setOpen(true)}>+ Jadwalkan</Button>} />

      {compliance.data && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
          <Stat label="Total Rencana" value={compliance.data.total} color="#2563eb" />
          <Stat label="Selesai (DONE)" value={compliance.data.done} color="#16a34a" />
          <Stat label="Sedang Dikunjungi" value={compliance.data.checkedIn} color="#0d9488" />
          <Stat label="Kepatuhan" value={`${compliance.data.compliancePct}%`} color="#d97706" />
        </div>
      )}

      <div className="flex flex-wrap gap-2 mb-4 items-center">
        <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-44" />
        <Select value={salesmanFilter} onChange={(e) => setSalesmanFilter(e.target.value)} className="w-56"><option value="">Semua salesman</option>{salesmen.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</Select>
        <div className="ml-auto flex gap-1 bg-slate-100 rounded-xl p-1">
          <button onClick={() => setView("list")} className={`px-3 py-1.5 rounded-lg text-sm font-medium ${view === "list" ? "bg-white shadow text-slate-800" : "text-slate-500"}`}>Daftar</button>
          <button onClick={() => setView("map")} className={`px-3 py-1.5 rounded-lg text-sm font-medium ${view === "map" ? "bg-white shadow text-slate-800" : "text-slate-500"}`}>🗺️ Peta</button>
        </div>
      </div>

      {view === "map" && (
        <Card className="p-3 mb-4">
          <OutletMap points={mapPoints} />
          <div className="text-xs text-slate-500 mt-2 flex gap-4">
            <span>📍 <span className="inline-block w-3 h-3 rounded-full align-middle" style={{ background: "#2563eb" }} /> Belum dikunjungi</span>
            <span><span className="inline-block w-3 h-3 rounded-full align-middle" style={{ background: "#16a34a" }} /> Sudah dikunjungi</span>
            <span className="text-slate-400">{mapPoints.length} outlet ber-GPS dari {plans.data?.length ?? 0} rencana</span>
          </div>
        </Card>
      )}

      {view === "list" && (
      <Card>
        {plans.isLoading ? <div className="p-8 text-center text-slate-400">Memuat...</div> : !plans.data?.length ? <Empty msg="Belum ada rencana kunjungan pada tanggal ini" /> : (
          <Table head={["Salesman", "Outlet", "Tujuan", "Check-in", "Check-out", "Status"]}>
            {plans.data.map((p) => (
              <tr key={p.id} className="hover:bg-slate-50">
                <td className="px-4 py-3">{p.salesman?.name}</td>
                <td className="px-4 py-3">{p.customer?.name}<div className="text-xs text-slate-400">{p.customer?.lat ? "📍 ada titik GPS" : "⚠ outlet belum ada koordinat"}</div></td>
                <td className="px-4 py-3 text-slate-500">{PURPOSES.find((x) => x[0] === p.purpose)?.[1] ?? p.purpose}</td>
                <td className="px-4 py-3 text-slate-500">{p.checkInAt ? `${new Date(p.checkInAt).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}${p.checkInDistanceM != null ? ` · ${p.checkInDistanceM}m` : ""}` : "-"}</td>
                <td className="px-4 py-3 text-slate-500">{p.checkOutAt ? new Date(p.checkOutAt).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }) : "-"}</td>
                <td className="px-4 py-3"><Badge value={p.status === "DONE" ? "PAID" : p.status === "CHECKED_IN" ? "CONFIRMED" : p.status === "MISSED" ? "CANCELLED" : "DRAFT"} /> <span className="text-xs text-slate-500">{p.status}</span></td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      )}

      {open && <PlanModal salesmen={salesmen} defaultDate={date} onClose={() => setOpen(false)} onSaved={() => { qc.invalidateQueries({ queryKey: ["plans"] }); qc.invalidateQueries({ queryKey: ["compliance"] }); setOpen(false); }} />}
    </div>
  );
}

function Stat({ label, value, color }: { label: string; value: any; color: string }) {
  return <div className="rounded-2xl p-4 text-white shadow-md" style={{ background: `linear-gradient(135deg, ${color}, ${color}cc)` }}><div className="text-xs opacity-90">{label}</div><div className="text-2xl font-extrabold">{value}</div></div>;
}

function PlanModal({ salesmen, defaultDate, onClose, onSaved }: { salesmen: any[]; defaultDate: string; onClose: () => void; onSaved: () => void }) {
  const customers = useOptions("/master/customers", "customers", (c) => ({ value: c.id, label: c.name }));
  const [salesmanId, setSalesmanId] = useState("");
  const [date, setDate] = useState(defaultDate);
  const [rows, setRows] = useState<{ customerId: string; purpose: string }[]>([{ customerId: "", purpose: "KANVASING" }]);
  const [err, setErr] = useState("");
  const save = useMutation({
    mutationFn: () => unwrap(api.post("/sfa/plans", { salesmanId, planDate: date, items: rows.filter((r) => r.customerId) })),
    onSuccess: onSaved,
    onError: (e) => setErr(apiError(e)),
  });
  return (
    <Modal title="Jadwalkan Kunjungan" onClose={onClose}>
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Salesman *"><Select value={salesmanId} onChange={(e) => setSalesmanId(e.target.value)}><option value="">— pilih —</option>{salesmen.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</Select></Field>
          <Field label="Tanggal *"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        </div>
        <div className="text-xs font-medium text-slate-600">Outlet yang dikunjungi</div>
        {rows.map((r, i) => (
          <div key={i} className="flex gap-2 items-center">
            <Select className="flex-1" value={r.customerId} onChange={(e) => setRows(rows.map((x, j) => j === i ? { ...x, customerId: e.target.value } : x))}><option value="">— outlet —</option>{customers.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</Select>
            <Select className="w-36" value={r.purpose} onChange={(e) => setRows(rows.map((x, j) => j === i ? { ...x, purpose: e.target.value } : x))}>{PURPOSES.map((p) => <option key={p[0]} value={p[0]}>{p[1]}</option>)}</Select>
            <button onClick={() => setRows(rows.filter((_, j) => j !== i))} className="text-red-400 px-1">×</button>
          </div>
        ))}
        <Button variant="secondary" onClick={() => setRows([...rows, { customerId: "", purpose: "KANVASING" }])}>+ Outlet</Button>
        <p className="text-[11px] text-slate-400">Pastikan outlet sudah punya titik GPS (di master Pelanggan / dari mobile) agar validasi radius check-in berfungsi.</p>
        {err && <div className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{err}</div>}
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>Batal</Button><Button disabled={save.isPending || !salesmanId || !rows.some((r) => r.customerId)} onClick={() => save.mutate()}>Simpan Jadwal</Button></div>
      </div>
    </Modal>
  );
}
