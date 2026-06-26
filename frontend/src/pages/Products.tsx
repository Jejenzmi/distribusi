import { CrudPage, useOptions } from "../components/CrudPage";
import { fmtIDR } from "../components/ui";

interface Product {
  id: string;
  sku: string;
  name: string;
  category?: { name: string };
  uom?: { code: string };
  costPrice: string;
  salePrice: string;
  minStock: string;
  isActive: boolean;
}

export default function Products() {
  const categories = useOptions("/master/categories", "categories", (c) => ({ value: c.id, label: c.name }));
  const uoms = useOptions("/master/uoms", "uoms", (u) => ({ value: u.id, label: `${u.code} — ${u.name}` }));

  return (
    <CrudPage<Product>
      title="Produk"
      subtitle="Master data barang"
      endpoint="/master/products"
      queryKey="products"
      columns={[
        { header: "SKU", render: (r) => <span className="font-medium">{r.sku}</span> },
        { header: "Nama", render: (r) => r.name },
        { header: "Kategori", render: (r) => r.category?.name ?? "-" },
        { header: "Satuan", render: (r) => r.uom?.code ?? "-" },
        { header: "Harga Jual", render: (r) => fmtIDR(r.salePrice) },
        { header: "Min Stok", render: (r) => Number(r.minStock) },
      ]}
      fields={[
        { name: "sku", label: "SKU", required: true, editable: false },
        { name: "name", label: "Nama Produk", required: true },
        { name: "categoryId", label: "Kategori", type: "select", options: categories },
        { name: "uomId", label: "Satuan", type: "select", required: true, options: uoms },
        { name: "costPrice", label: "Harga Beli", type: "number" },
        { name: "salePrice", label: "Harga Jual", type: "number" },
        { name: "minStock", label: "Min Stok (ROP)", type: "number" },
      ]}
    />
  );
}
