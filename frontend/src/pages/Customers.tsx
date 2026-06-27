import { CrudPage } from "../components/CrudPage";
import { fmtIDR } from "../components/ui";

interface Customer {
  id: string;
  code: string;
  name: string;
  phone?: string;
  address?: string;
  npwp?: string;
  creditLimit: string;
}

export default function Customers() {
  return (
    <CrudPage<Customer>
      title="Pelanggan"
      subtitle="Master data pelanggan"
      endpoint="/master/customers"
      queryKey="customers"
      columns={[
        { header: "Kode", render: (r) => <span className="font-medium">{r.code}</span> },
        { header: "Nama", render: (r) => r.name },
        { header: "Telepon", render: (r) => r.phone ?? "-" },
        { header: "Limit Kredit", render: (r) => fmtIDR(r.creditLimit) },
      ]}
      fields={[
        { name: "code", label: "Kode", required: true, editable: false },
        { name: "name", label: "Nama", required: true },
        { name: "phone", label: "Telepon" },
        { name: "region", label: "Wilayah (Provinsi → Desa)", type: "address" },
        { name: "address", label: "Alamat Detail (jalan, no, RT/RW)" },
        { name: "npwp", label: "NPWP" },
        { name: "creditLimit", label: "Limit Kredit", type: "number" },
      ]}
    />
  );
}
