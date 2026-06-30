import { useEffect } from "react";
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api, unwrap } from "../lib/api";

const rupiah = (n: any) => "Rp " + Number(n || 0).toLocaleString("id-ID");
const tgl = (d: any) => (d ? new Date(d).toLocaleDateString("id-ID", { day: "2-digit", month: "long", year: "numeric" }) : "-");

const SATUAN = ["", "satu", "dua", "tiga", "empat", "lima", "enam", "tujuh", "delapan", "sembilan", "sepuluh", "sebelas"];
function terbilang(n: number): string {
  n = Math.floor(Math.abs(n));
  if (n < 12) return SATUAN[n];
  if (n < 20) return terbilang(n - 10) + " belas";
  if (n < 100) return terbilang(Math.floor(n / 10)) + " puluh " + terbilang(n % 10);
  if (n < 200) return "seratus " + terbilang(n - 100);
  if (n < 1000) return terbilang(Math.floor(n / 100)) + " ratus " + terbilang(n % 100);
  if (n < 2000) return "seribu " + terbilang(n - 1000);
  if (n < 1000000) return terbilang(Math.floor(n / 1000)) + " ribu " + terbilang(n % 1000);
  if (n < 1000000000) return terbilang(Math.floor(n / 1000000)) + " juta " + terbilang(n % 1000000);
  return terbilang(Math.floor(n / 1000000000)) + " miliar " + terbilang(n % 1000000000);
}

const TITLES: Record<string, string> = { faktur: "FAKTUR / INVOICE", "surat-jalan": "SURAT JALAN", po: "PURCHASE ORDER", kuitansi: "KUITANSI" };
const PATHS: Record<string, (id: string) => string> = {
  faktur: (id) => `/finance/invoices/${id}`,
  kuitansi: (id) => `/finance/invoices/${id}`,
  "surat-jalan": (id) => `/logistics/shipments/${id}`,
  po: (id) => `/purchasing/orders/${id}`,
};

export default function PrintDoc() {
  const { type = "faktur", id = "" } = useParams();
  const company = useQuery({ queryKey: ["company"], queryFn: () => unwrap<any>(api.get("/settings")) });
  const doc = useQuery({ queryKey: ["printdoc", type, id], queryFn: () => unwrap<any>(api.get(PATHS[type](id))) });

  useEffect(() => {
    if (company.data && doc.data) { document.title = `${TITLES[type]} ${doc.data.number ?? ""}`; setTimeout(() => window.print(), 600); }
  }, [company.data, doc.data, type]);

  if (company.isLoading || doc.isLoading) return <div style={{ padding: 40 }}>Memuat dokumen…</div>;
  if (!doc.data) return <div style={{ padding: 40 }}>Dokumen tidak ditemukan.</div>;
  const c = company.data ?? {};
  const d = doc.data;

  const so = d.salesOrder ?? {};
  const items: any[] = type === "po" ? d.items ?? [] : so.items ?? [];
  const showPrice = type === "faktur" || type === "po";

  const party = type === "po"
    ? { label: "Kepada Vendor", name: d.vendor?.name, address: d.vendor?.address }
    : { label: type === "kuitansi" ? "Telah diterima dari" : "Kepada Pelanggan", name: d.customer?.name, address: d.customer?.address };

  const subtotal = type === "po" ? items.reduce((s, i) => s + Number(i.subtotal), 0) : Number(so.subtotal ?? 0);
  const discount = Number(so.discount ?? 0);
  const tax = Number(so.taxAmount ?? 0);
  const total = type === "faktur" ? Number(d.total) : type === "po" ? items.reduce((s, i) => s + Number(i.subtotal), 0) : Number(so.total ?? 0);

  return (
    <div className="print-doc">
      <style>{`
        @page { size: A4; margin: 14mm; }
        @media print { .no-print { display: none !important; } body { background: white; } }
        .print-doc { font-family: Arial, Helvetica, sans-serif; color: #111; max-width: 760px; margin: 0 auto; padding: 24px; font-size: 12.5px; }
        .print-doc h1 { font-size: 20px; margin: 0; letter-spacing: 1px; }
        .print-doc table { width: 100%; border-collapse: collapse; }
        .pd-items th, .pd-items td { border: 1px solid #999; padding: 6px 8px; }
        .pd-items th { background: #f1f5f9; text-align: left; font-size: 11.5px; }
        .pd-right { text-align: right; }
      `}</style>

      <button className="no-print" onClick={() => window.print()} style={{ position: "fixed", top: 16, right: 16, padding: "10px 18px", background: "#0e7490", color: "#fff", border: 0, borderRadius: 8, cursor: "pointer", fontWeight: 700 }}>🖨️ Cetak / Simpan PDF</button>

      <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "2px solid #0e7490", paddingBottom: 12, marginBottom: 16 }}>
        <div>
          <div style={{ fontSize: 17, fontWeight: 800, color: "#13284b" }}>{c.companyName}</div>
          <div style={{ color: "#555", maxWidth: 380 }}>{c.address}{c.city ? `, ${c.city}` : ""}{c.province ? `, ${c.province}` : ""}</div>
          <div style={{ color: "#555" }}>{c.phone && `Telp: ${c.phone}`} {c.email && ` · ${c.email}`}</div>
          {c.npwp && <div style={{ color: "#555" }}>NPWP: {c.npwp}</div>}
        </div>
        <div style={{ textAlign: "right" }}>
          <h1>{TITLES[type]}</h1>
          <div style={{ marginTop: 6 }}><b>No:</b> {d.number}</div>
          <div><b>Tanggal:</b> {tgl(d.date)}</div>
          {type === "faktur" && d.dueDate && <div><b>Jatuh tempo:</b> {tgl(d.dueDate)}</div>}
        </div>
      </div>

      <div style={{ marginBottom: 14 }}>
        <div style={{ color: "#777", fontSize: 11 }}>{party.label}</div>
        <div style={{ fontWeight: 700, fontSize: 14 }}>{party.name}</div>
        <div style={{ color: "#555" }}>{party.address}</div>
        {so.salesman?.name && <div style={{ color: "#777", fontSize: 11, marginTop: 2 }}>Salesman: {so.salesman.name}</div>}
      </div>

      {type === "kuitansi" ? (
        <div style={{ border: "1px solid #999", borderRadius: 8, padding: 18, lineHeight: 1.9 }}>
          <div>Telah terima dari : <b>{d.customer?.name}</b></div>
          <div>Uang sejumlah : <b style={{ textTransform: "capitalize" }}>{terbilang(Number(d.paidAmount || d.total))} rupiah</b></div>
          <div>Untuk pembayaran : Faktur <b>{d.number}</b></div>
          <div style={{ marginTop: 10, display: "inline-block", background: "#13284b", color: "#fff", padding: "6px 16px", borderRadius: 6, fontSize: 16, fontWeight: 800 }}>{rupiah(d.paidAmount || d.total)}</div>
        </div>
      ) : (
        <table className="pd-items">
          <thead><tr><th style={{ width: 28 }}>No</th><th>Produk</th><th className="pd-right" style={{ width: 60 }}>Qty</th>{showPrice && <th className="pd-right" style={{ width: 110 }}>Harga</th>}{showPrice && <th className="pd-right" style={{ width: 120 }}>Jumlah</th>}</tr></thead>
          <tbody>
            {items.map((it, i) => (
              <tr key={it.id}><td>{i + 1}</td><td>{it.product?.name}<div style={{ color: "#888", fontSize: 10 }}>{it.product?.sku}{it.batchNo ? ` · batch ${it.batchNo}` : ""}</div></td><td className="pd-right">{Number(it.qty)}</td>{showPrice && <td className="pd-right">{rupiah(it.price)}</td>}{showPrice && <td className="pd-right">{rupiah(it.subtotal)}</td>}</tr>
            ))}
            {items.length === 0 && <tr><td colSpan={showPrice ? 5 : 3} style={{ textAlign: "center", color: "#999" }}>Tidak ada item</td></tr>}
          </tbody>
        </table>
      )}

      {showPrice && (
        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 12 }}>
          <table style={{ width: 300 }}>
            <tbody>
              <tr><td>Subtotal</td><td className="pd-right">{rupiah(subtotal)}</td></tr>
              {discount > 0 && <tr><td>Diskon</td><td className="pd-right">-{rupiah(discount)}</td></tr>}
              {tax > 0 && <tr><td>PPN</td><td className="pd-right">{rupiah(tax)}</td></tr>}
              <tr style={{ fontWeight: 800, fontSize: 15, borderTop: "2px solid #333" }}><td>TOTAL</td><td className="pd-right">{rupiah(total)}</td></tr>
              {type === "faktur" && Number(d.paidAmount) > 0 && <tr><td>Terbayar</td><td className="pd-right">{rupiah(d.paidAmount)}</td></tr>}
              {type === "faktur" && Number(d.paidAmount) > 0 && <tr style={{ fontWeight: 700 }}><td>Sisa</td><td className="pd-right">{rupiah(Number(d.total) - Number(d.paidAmount))}</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {showPrice && type === "faktur" && <div style={{ marginTop: 10, fontStyle: "italic", color: "#555" }}>Terbilang: <span style={{ textTransform: "capitalize" }}>{terbilang(total)} rupiah</span></div>}

      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 48 }}>
        <div style={{ textAlign: "center" }}><div style={{ color: "#777" }}>{type === "surat-jalan" ? "Penerima" : "Hormat kami"}</div><div style={{ marginTop: 56, borderTop: "1px solid #333", width: 160 }}>{type === "surat-jalan" ? "(.....................)" : c.companyName}</div></div>
        <div style={{ textAlign: "center" }}><div style={{ color: "#777" }}>{type === "surat-jalan" ? "Pengirim/Sopir" : type === "po" ? "Penanggung Jawab" : "Penerima"}</div><div style={{ marginTop: 56, borderTop: "1px solid #333", width: 160 }}>{c.director || "(.....................)"}</div></div>
      </div>
    </div>
  );
}
