import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import { Card, Empty, PageHeader, Table, Modal, fmtIDR } from "../components/ui";

interface Profile {
  customerId: string;
  code: string;
  name: string;
  creditLimit: number;
  outstanding: number;
  available: number;
  overdueAmount: number;
  overdueCount: number;
  utilization: number;
  invoiceCount: number;
  score: number;
  riskClass: "LOW" | "MEDIUM" | "HIGH";
  recommendation: string;
  factors: { label: string; impact: number }[];
}
interface Summary { totalCustomers: number; totalOutstanding: number; totalOverdue: number; high: number; medium: number; low: number }

const RISK_STYLE: Record<string, string> = {
  LOW: "bg-green-100 text-green-700",
  MEDIUM: "bg-amber-100 text-amber-700",
  HIGH: "bg-red-100 text-red-700",
};
const RISK_LABEL: Record<string, string> = { LOW: "Rendah", MEDIUM: "Sedang", HIGH: "Tinggi" };

function ScoreBar({ score }: { score: number }) {
  const color = score >= 75 ? "bg-green-500" : score >= 50 ? "bg-amber-500" : "bg-red-500";
  return (
    <div className="flex items-center gap-2">
      <div className="w-24 h-2 bg-slate-200 rounded-full overflow-hidden">
        <div className={`h-full ${color}`} style={{ width: `${score}%` }} />
      </div>
      <span className="text-sm font-medium tabular-nums">{score}</span>
    </div>
  );
}

function Stat({ label, value, color = "text-slate-700" }: { label: string; value: string; color?: string }) {
  return (
    <Card className="p-4">
      <div className="text-xs text-slate-500">{label}</div>
      <div className={`text-2xl font-bold mt-1 ${color}`}>{value}</div>
    </Card>
  );
}

export default function Risk() {
  const [detail, setDetail] = useState<Profile | null>(null);
  const { data, isLoading } = useQuery({
    queryKey: ["risk-customers"],
    queryFn: async () => {
      const res = await api.get("/risk/customers");
      return { profiles: res.data.data as Profile[], summary: res.data.meta as Summary };
    },
  });

  return (
    <div>
      <PageHeader title="Manajemen Risiko" subtitle="Credit scoring pelanggan & analisis kelayakan kredit" />

      {data && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mb-5">
          <Stat label="Total Piutang" value={fmtIDR(data.summary.totalOutstanding)} color="text-amber-600" />
          <Stat label="Jatuh Tempo" value={fmtIDR(data.summary.totalOverdue)} color="text-red-600" />
          <Stat label="Risiko Tinggi" value={String(data.summary.high)} color="text-red-600" />
          <Stat label="Risiko Sedang" value={String(data.summary.medium)} color="text-amber-600" />
          <Stat label="Risiko Rendah" value={String(data.summary.low)} color="text-green-600" />
        </div>
      )}

      <Card>
        {isLoading ? (
          <div className="p-8 text-center text-slate-400">Memuat...</div>
        ) : !data?.profiles.length ? (
          <Empty />
        ) : (
          <Table head={["Pelanggan", "Skor Kredit", "Risiko", "Limit", "Piutang", "Jatuh Tempo", "Sisa Limit", ""]}>
            {data.profiles.map((p) => (
              <tr key={p.customerId} className="hover:bg-slate-50 cursor-pointer" onClick={() => setDetail(p)}>
                <td className="px-4 py-3"><span className="font-medium">{p.name}</span><span className="text-slate-400 text-xs ml-2">{p.code}</span></td>
                <td className="px-4 py-3"><ScoreBar score={p.score} /></td>
                <td className="px-4 py-3"><span className={`px-2 py-0.5 rounded-full text-xs font-medium ${RISK_STYLE[p.riskClass]}`}>{RISK_LABEL[p.riskClass]}</span></td>
                <td className="px-4 py-3 text-slate-600">{fmtIDR(p.creditLimit)}</td>
                <td className="px-4 py-3">{fmtIDR(p.outstanding)}</td>
                <td className={`px-4 py-3 ${p.overdueAmount > 0 ? "text-red-600 font-medium" : "text-slate-400"}`}>{fmtIDR(p.overdueAmount)}</td>
                <td className="px-4 py-3 font-medium">{fmtIDR(p.available)}</td>
                <td className="px-4 py-3 text-right text-blue-600 text-xs">Detail →</td>
              </tr>
            ))}
          </Table>
        )}
      </Card>

      {detail && (
        <Modal title={`Analisis Kredit — ${detail.name}`} onClose={() => setDetail(null)}>
          <div className="space-y-4">
            <div className="flex items-center gap-4">
              <div className={`text-4xl font-bold ${detail.score >= 75 ? "text-green-600" : detail.score >= 50 ? "text-amber-600" : "text-red-600"}`}>{detail.score}</div>
              <div>
                <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${RISK_STYLE[detail.riskClass]}`}>Risiko {RISK_LABEL[detail.riskClass]}</span>
                <p className="text-sm text-slate-500 mt-1">{detail.invoiceCount} faktur · utilisasi {(detail.utilization * 100).toFixed(0)}%</p>
              </div>
            </div>

            <div className="bg-slate-50 rounded-lg p-3 text-sm space-y-1">
              <div className="flex justify-between"><span className="text-slate-500">Limit Kredit</span><span>{fmtIDR(detail.creditLimit)}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Piutang Berjalan</span><span>{fmtIDR(detail.outstanding)}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Jatuh Tempo ({detail.overdueCount})</span><span className={detail.overdueAmount > 0 ? "text-red-600" : ""}>{fmtIDR(detail.overdueAmount)}</span></div>
              <div className="flex justify-between font-semibold border-t border-slate-200 pt-1 mt-1"><span>Sisa Limit</span><span>{fmtIDR(detail.available)}</span></div>
            </div>

            <div>
              <div className="text-xs font-medium text-slate-600 mb-1">Faktor Skor</div>
              {detail.factors.map((f, i) => (
                <div key={i} className="flex justify-between text-sm py-0.5">
                  <span className="text-slate-600">{f.label}</span>
                  <span className={f.impact < 0 ? "text-red-600" : "text-slate-400"}>{f.impact}</span>
                </div>
              ))}
            </div>

            <div className="text-sm bg-blue-50 text-blue-800 rounded-lg px-3 py-2">{detail.recommendation}</div>
          </div>
        </Modal>
      )}
    </div>
  );
}
