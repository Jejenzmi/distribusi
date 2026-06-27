import { CrudPage } from "../components/CrudPage";

interface Category { id: string; code: string; name: string }

export default function Categories() {
  return (
    <CrudPage<Category>
      title="Kategori Produk"
      subtitle="Master kategori — tambah kategori baru sesuai kebutuhan"
      endpoint="/master/categories"
      queryKey="categories"
      columns={[
        { header: "Kode", render: (r) => <span className="font-medium">{r.code}</span> },
        { header: "Nama", render: (r) => r.name },
      ]}
      fields={[
        { name: "code", label: "Kode", required: true, editable: false },
        { name: "name", label: "Nama Kategori", required: true },
      ]}
    />
  );
}
