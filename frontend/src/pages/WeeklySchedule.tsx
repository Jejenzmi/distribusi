import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap, apiError } from "../lib/api";
import { useOptions } from "../components/CrudPage";
import { Button, Card, PageHeader, Field, Select } from "../components/ui";

const DAYS = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];
const PURPOSES = [["KANVASING", "Kanvasing"], ["TAKING_ORDER", "Taking Order"], ["COLLECTION", "Penagihan"], ["SURVEY", "Survei"]];

function thisMonday() {
  const d = new Date();
  const m = new Date(d);
  m.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return m.toISOString().slice(0, 10);
}

export default function WeeklySchedule() {
  const qc = useQueryClient();
  const salesmen = useOptions("/sfa/salesmen", "salesmen", (s) => ({ value: s.id, label: `${s.code} — ${s.name}` }));
  const customers = useOptions("/master/customers", "customers", (c) => ({ value: c.id, label: c.name }));
  const [salesmanId, setSalesmanId] = useState("");
  const [weekStart, setWeekStart] = useState(thisMonday());
  const [msg, setMsg] = useState("");

  const sched = useQuery({ queryKey: ["schedules", salesmanId], queryFn: () => unwrap<any[]>(api.get(`/sfa/schedules?salesmanId=${salesmanId}`)), enabled: !!salesmanId });

  const addRow = useMutation({
    mutationFn: (v: { dayOfWeek: number; customerId: string; purpose: string }) => unwrap(api.post("/sfa/schedules", { salesmanId, ...v })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["schedules"] }),
    onError: (e) => alert(apiError(e)),
  });
  const delRow = useMutation({
    mutationFn: (id: string) => unwrap(api.delete(`/sfa/schedules/${id}`)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["schedules"] }),
  });
  const generate = useMutation({
    mutationFn: () => unwrap<any>(api.post("/sfa/schedules/generate", { weekStart })),
    onSuccess: (r: any) => setMsg(`✅ Terbit: ${r.created} kunjungan dibuat, ${r.salesmenNotified} salesman dinotifikasi.`),
    onError: (e) => setMsg("❌ " + apiError(e)),
  });

  return (
    <div>
      <PageHeader title="Jadwal Kunjungan Mingguan (Berulang)" subtitle="SPV menyusun pola tetap per hari → terbitkan jadi rencana kunjungan + notifikasi salesman" />

      <Card className="p-4 mb-4">
        <div className="grid sm:grid-cols-3 gap-3 items-end">
          <Field label="Salesman"><Select value={salesmanId} onChange={(e) => setSalesmanId(e.target.value)}><option value="">— pilih salesman —</option>{salesmen.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</Select></Field>
          <Field label="Minggu mulai (Senin)"><input type="date" value={weekStart} onChange={(e) => setWeekStart(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-200 text-sm" /></Field>
          <Button disabled={generate.isPending} onClick={() => generate.mutate()}>📤 Terbitkan Minggu Ini (semua salesman)</Button>
        </div>
        {msg && <div className={`mt-3 text-sm rounded-lg px-3 py-2 ${msg.startsWith("✅") ? "bg-green-50 text-green-700" : "bg-red-50 text-red-600"}`}>{msg}</div>}
        <p className="text-[11px] text-slate-400 mt-2">Pola berlaku berulang tiap minggu. "Terbitkan" membuat rencana kunjungan untuk minggu terpilih (anti-duplikat) lalu mengirim notifikasi ke salesman.</p>
      </Card>

      {!salesmanId ? (
        <Card><div className="p-8 text-center text-slate-400">Pilih salesman untuk menyusun pola mingguannya.</div></Card>
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {DAYS.map((day, i) => {
            const dow = i + 1;
            const rows = (sched.data ?? []).filter((s) => s.dayOfWeek === dow);
            return (
              <Card key={dow} className="p-4">
                <div className="font-bold text-slate-700 mb-2">{day}</div>
                {rows.length === 0 && <div className="text-xs text-slate-400 mb-2">Belum ada outlet</div>}
                {rows.map((r) => (
                  <div key={r.id} className="flex items-center justify-between text-sm py-1 border-b border-slate-50 last:border-0">
                    <div><div>{r.customer?.name}</div><div className="text-[11px] text-slate-400">{PURPOSES.find((p) => p[0] === r.purpose)?.[1]}</div></div>
                    <button onClick={() => delRow.mutate(r.id)} className="text-red-400 hover:text-red-600 text-lg leading-none">×</button>
                  </div>
                ))}
                <AddOutlet customers={customers} onAdd={(customerId, purpose) => addRow.mutate({ dayOfWeek: dow, customerId, purpose })} />
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

function AddOutlet({ customers, onAdd }: { customers: any[]; onAdd: (c: string, p: string) => void }) {
  const [c, setC] = useState("");
  const [p, setP] = useState("KANVASING");
  return (
    <div className="mt-3 pt-3 border-t border-slate-100 space-y-2">
      <Select value={c} onChange={(e) => setC(e.target.value)}><option value="">+ outlet…</option>{customers.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}</Select>
      {c && (
        <div className="flex gap-2">
          <Select value={p} onChange={(e) => setP(e.target.value)} className="flex-1">{PURPOSES.map((x) => <option key={x[0]} value={x[0]}>{x[1]}</option>)}</Select>
          <Button onClick={() => { onAdd(c, p); setC(""); }}>+</Button>
        </div>
      )}
    </div>
  );
}
