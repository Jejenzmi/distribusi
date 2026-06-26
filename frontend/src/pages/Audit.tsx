import { useQuery } from "@tanstack/react-query";
import { api, unwrap } from "../lib/api";
import { Card, Empty, PageHeader, Table, Badge, fmtDate } from "../components/ui";

interface Log {
  id: string;
  action: string;
  entity: string;
  entityId?: string;
  createdAt: string;
  user?: { username: string; fullName: string };
}

export default function Audit() {
  const { data, isLoading } = useQuery({ queryKey: ["audit"], queryFn: () => unwrap<Log[]>(api.get("/admin/audit")) });

  return (
    <div>
      <PageHeader title="Audit Log" subtitle="Jejak seluruh aktivitas perubahan data" />
      <Card>
        {isLoading ? (
          <div className="p-8 text-center text-slate-400">Memuat...</div>
        ) : !data?.length ? (
          <Empty />
        ) : (
          <Table head={["Waktu", "User", "Aksi", "Entitas", "ID"]}>
            {data.map((l) => (
              <tr key={l.id} className="hover:bg-slate-50">
                <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{fmtDate(l.createdAt)} {new Date(l.createdAt).toLocaleTimeString("id-ID")}</td>
                <td className="px-4 py-3">{l.user?.fullName ?? "-"}</td>
                <td className="px-4 py-3"><Badge value={l.action === "CREATE" ? "CONFIRMED" : l.action === "DELETE" ? "CANCELLED" : "DRAFT"} /> <span className="ml-1 text-xs text-slate-500">{l.action}</span></td>
                <td className="px-4 py-3">{l.entity}</td>
                <td className="px-4 py-3 text-slate-400 text-xs">{l.entityId ?? "-"}</td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </div>
  );
}
