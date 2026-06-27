import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api, unwrap } from "../lib/api";
import { Card, PageHeader, Button, Empty, Table } from "../components/ui";
import { ImportProducts } from "../components/ImportProducts";

interface Principal { id: string; code: string; name: string; phone?: string; productCount: number }

export default function Principals() {
  const nav = useNavigate();
  const principals = useQuery({ queryKey: ["principals"], queryFn: () => unwrap<Principal[]>(api.get("/master/principals")) });
  const opts = (principals.data ?? []).map((p) => ({ value: p.id, label: p.name }));
  const totalProducts = (principals.data ?? []).reduce((s, p) => s + p.productCount, 0);

  return (
    <div>
      <PageHeader
        title="Prinsipal"
        subtitle="Pemilik merek/produsen yang produknya didistribusikan DBM"
        action={
          <div className="flex gap-2">
            <ImportProducts principals={opts} label="📥 Impor Katalog" />
            <Button onClick={() => nav("/vendors")}>+ Tambah (via Vendor)</Button>
          </div>
        }
      />

      {principals.data && (
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 mb-5">
          <div className="rounded-2xl p-4 text-white shadow-md" style={{ background: "linear-gradient(135deg,#2563eb,#1d4ed8)" }}>
            <div className="text-xs opacity-90">🏷️ Jumlah Prinsipal</div>
            <div className="text-2xl font-extrabold">{principals.data.length}</div>
          </div>
          <div className="rounded-2xl p-4 text-white shadow-md" style={{ background: "linear-gradient(135deg,#0d9488,#0e7490)" }}>
            <div className="text-xs opacity-90">📦 Total Produk Terdistribusi</div>
            <div className="text-2xl font-extrabold">{totalProducts}</div>
          </div>
        </div>
      )}

      <Card>
        {principals.isLoading ? (
          <div className="p-8 text-center text-slate-400">Memuat...</div>
        ) : !principals.data?.length ? (
          <Empty msg="Belum ada prinsipal. Tandai vendor sebagai Prinsipal di menu Vendor." />
        ) : (
          <Table head={["Kode", "Nama Prinsipal", "Telepon", "Jumlah Produk", ""]}>
            {principals.data.map((p) => (
              <tr key={p.id} className="hover:bg-slate-50">
                <td className="px-4 py-3 font-medium">{p.code}</td>
                <td className="px-4 py-3">{p.name}</td>
                <td className="px-4 py-3 text-slate-500">{p.phone ?? "-"}</td>
                <td className="px-4 py-3">
                  <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold bg-blue-100 text-blue-700">{p.productCount} produk</span>
                </td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  <ImportProducts principals={opts} fixedPrincipalId={p.id} label="📥 Impor" />
                  <Button variant="ghost" onClick={() => nav(`/products?principal=${p.id}`)}>Lihat Produk</Button>
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </div>
  );
}
