import { CrudPage } from "../components/CrudPage";

interface Vendor {
  id: string;
  code: string;
  name: string;
  phone?: string;
  address?: string;
  npwp?: string;
  isTransporter?: boolean;
  isPrincipal?: boolean;
}

export default function Vendors() {
  return (
    <CrudPage<Vendor>
      title="Vendor"
      subtitle="Master data pemasok"
      endpoint="/master/vendors"
      queryKey="vendors"
      columns={[
        { header: "Kode", render: (r) => <span className="font-medium">{r.code}</span> },
        { header: "Nama", render: (r) => r.name },
        { header: "Telepon", render: (r) => r.phone ?? "-" },
        { header: "Jenis", render: (r) => (
          <div className="flex flex-wrap gap-1">
            {r.isPrincipal && <span className="inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold bg-blue-100 text-blue-700">🏷️ Prinsipal</span>}
            {r.isTransporter && <span className="inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold bg-purple-100 text-purple-700">🏭 Transporter</span>}
            {!r.isPrincipal && !r.isTransporter && <span className="text-slate-400 text-xs">Pemasok</span>}
          </div>
        ) },
      ]}
      fields={[
        { name: "code", label: "Kode", required: true, editable: false },
        { name: "name", label: "Nama", required: true },
        { name: "phone", label: "Telepon" },
        { name: "region", label: "Wilayah (Provinsi → Desa)", type: "address" },
        { name: "address", label: "Alamat Detail (jalan, no, RT/RW)" },
        { name: "npwp", label: "NPWP" },
        { name: "paymentTermDays", label: "Termin Pembayaran (hari)", type: "number", defaultValue: 30 },
        { name: "isPrincipal", label: "Prinsipal (pemilik merek/produsen yang produknya didistribusikan DBM)", type: "checkbox" },
        { name: "isTransporter", label: "Transporter / Forwarder (muncul di pilihan Logistik)", type: "checkbox" },
      ]}
    />
  );
}
