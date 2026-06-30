import { CrudPage, useOptions } from "../components/CrudPage";
import { fmtIDR } from "../components/ui";

interface Customer {
  id: string;
  code: string;
  name: string;
  phone?: string;
  address?: string;
  npwp?: string;
  channel?: string;
  creditLimit: string;
}

const CHANNELS = ["SUPERMARKET", "MINIMARKET", "PASAR", "GROSIR", "APOTEK", "TOKO_OBAT", "SALON", "RUMAH_SAKIT", "KLINIK"].map((c) => ({ value: c, label: c.replace("_", " ") }));

export default function Customers() {
  const branches = useOptions("/master/branches", "branches", (b) => ({ value: b.id, label: `${b.code} — ${b.name}` }));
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
        { name: "channel", label: "Segmen Outlet (untuk price-list & promo)", type: "select", options: CHANNELS, required: true },
        { name: "branchId", label: "Cabang Pelayan", type: "select", options: branches },
        { name: "region", label: "Wilayah (Provinsi → Desa)", type: "address" },
        { name: "address", label: "Alamat Detail (jalan, no, RT/RW)" },
        { name: "npwp", label: "NPWP" },
        { name: "creditLimit", label: "Limit Kredit", type: "number" },
        { name: "paymentTermDays", label: "Termin Pembayaran (hari)", type: "number", defaultValue: 30 },
      ]}
    />
  );
}
