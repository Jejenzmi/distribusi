import { CrudPage, useOptions } from "../components/CrudPage";
import { ImportProducts } from "../components/ImportProducts";
import { fmtIDR } from "../components/ui";

interface Product {
  id: string;
  sku: string;
  barcode?: string;
  name: string;
  brand?: string;
  trackExpiry?: boolean;
  category?: { name: string };
  principal?: { name: string };
  uom?: { code: string };
  costPrice: string;
  salePrice: string;
  minStock: string;
  isActive: boolean;
}

export default function Products() {
  const categories = useOptions("/master/categories", "categories", (c) => ({ value: c.id, label: c.name }));
  const uoms = useOptions("/master/uoms", "uoms", (u) => ({ value: u.id, label: `${u.code} — ${u.name}` }));
  const principals = useOptions("/master/principals", "principals", (p) => ({ value: p.id, label: p.name }));

  return (
    <CrudPage<Product>
      title="Produk"
      subtitle="Katalog barang dari prinsipal — DBM mendistribusikan, bukan memproduksi"
      endpoint="/master/products"
      queryKey="products"
      headerExtra={<ImportProducts principals={principals} />}
      columns={[
        { header: "SKU", render: (r) => <span className="font-medium">{r.sku}</span> },
        { header: "Nama", render: (r) => r.name },
        { header: "Merek", render: (r) => r.brand ?? "-" },
        { header: "Prinsipal", render: (r) => r.principal?.name ?? "-" },
        { header: "Satuan", render: (r) => r.uom?.code ?? "-" },
        { header: "ED?", render: (r) => r.trackExpiry ? <span className="inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-700">Batch/ED</span> : <span className="text-slate-300 text-xs">-</span> },
        { header: "Harga Jual", render: (r) => fmtIDR(r.salePrice) },
      ]}
      fields={[
        { name: "sku", label: "SKU", required: true, editable: false },
        { name: "barcode", label: "Barcode (EAN/UPC) — scan langsung di kolom ini" },
        { name: "name", label: "Nama Produk", required: true },
        { name: "brand", label: "Merek" },
        { name: "principalId", label: "Prinsipal (pemilik merek)", type: "select", options: principals },
        { name: "categoryId", label: "Kategori", type: "select", options: categories },
        { name: "uomId", label: "Satuan Dasar", type: "select", required: true, options: uoms },
        { name: "costPrice", label: "Harga Beli", type: "number" },
        { name: "salePrice", label: "Harga Jual", type: "number" },
        { name: "minStock", label: "Min Stok (ROP)", type: "number" },
        { name: "trackExpiry", label: "Lacak Batch & Kadaluarsa (FEFO) — untuk obat/makanan", type: "checkbox" },
      ]}
    />
  );
}
