import { CrudPage, useOptions } from "../components/CrudPage";

interface Warehouse {
  id: string;
  code: string;
  name: string;
  branch?: { name: string };
}

export default function Warehouses() {
  const branches = useOptions("/master/branches", "branches", (b) => ({ value: b.id, label: b.name }));

  return (
    <CrudPage<Warehouse>
      title="Gudang"
      subtitle="Master lokasi penyimpanan"
      endpoint="/master/warehouses"
      queryKey="warehouses"
      columns={[
        { header: "Kode", render: (r) => <span className="font-medium">{r.code}</span> },
        { header: "Nama", render: (r) => r.name },
        { header: "Cabang", render: (r) => r.branch?.name ?? "-" },
      ]}
      fields={[
        { name: "code", label: "Kode", required: true, editable: false },
        { name: "name", label: "Nama", required: true },
        { name: "branchId", label: "Cabang", type: "select", required: true, options: branches },
      ]}
    />
  );
}
