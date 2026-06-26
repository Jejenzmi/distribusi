import { CrudPage } from "../components/CrudPage";

interface Vendor {
  id: string;
  code: string;
  name: string;
  phone?: string;
  address?: string;
  npwp?: string;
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
        { header: "Alamat", render: (r) => r.address ?? "-" },
      ]}
      fields={[
        { name: "code", label: "Kode", required: true, editable: false },
        { name: "name", label: "Nama", required: true },
        { name: "phone", label: "Telepon" },
        { name: "address", label: "Alamat" },
        { name: "npwp", label: "NPWP" },
      ]}
    />
  );
}
