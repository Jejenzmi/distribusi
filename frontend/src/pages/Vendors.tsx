import { CrudPage } from "../components/CrudPage";

interface Vendor {
  id: string;
  code: string;
  name: string;
  phone?: string;
  address?: string;
  npwp?: string;
  isTransporter?: boolean;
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
        { header: "Jenis", render: (r) => r.isTransporter ? <span className="inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold bg-purple-100 text-purple-700">🏭 Transporter</span> : <span className="text-slate-400 text-xs">Pemasok</span> },
      ]}
      fields={[
        { name: "code", label: "Kode", required: true, editable: false },
        { name: "name", label: "Nama", required: true },
        { name: "phone", label: "Telepon" },
        { name: "region", label: "Wilayah (Provinsi → Desa)", type: "address" },
        { name: "address", label: "Alamat Detail (jalan, no, RT/RW)" },
        { name: "npwp", label: "NPWP" },
        { name: "isTransporter", label: "Perusahaan Transporter / Forwarder (muncul di pilihan Logistik)", type: "checkbox" },
      ]}
    />
  );
}
