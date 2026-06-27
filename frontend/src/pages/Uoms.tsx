import { CrudPage } from "../components/CrudPage";

interface Uom { id: string; code: string; name: string }

export default function Uoms() {
  return (
    <CrudPage<Uom>
      title="Satuan (UoM)"
      subtitle="Master satuan — tambah jenis satuan baru (Lusin, Pack, Renteng, dll)"
      endpoint="/master/uoms"
      queryKey="uoms"
      columns={[
        { header: "Kode", render: (r) => <span className="font-medium">{r.code}</span> },
        { header: "Nama", render: (r) => r.name },
      ]}
      fields={[
        { name: "code", label: "Kode", required: true, editable: false },
        { name: "name", label: "Nama Satuan", required: true },
      ]}
    />
  );
}
