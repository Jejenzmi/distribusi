const idr = (n: any) => "Rp " + Number(n ?? 0).toLocaleString("id-ID", { maximumFractionDigits: 0 });
const num = (n: any) => Number(n ?? 0).toLocaleString("id-ID");
const dt = (d: any) => (d ? new Date(d).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" }) : "-");
const esc = (s: any) => String(s ?? "").replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" }[c]!));

function head(company: any, title: string, sub: string) {
  return `<div class="hd">
    <div><div class="co">${esc(company?.companyName ?? "PT Distriversa Buanamas")}</div>
      <div class="meta">${esc(company?.address ?? "")}${company?.npwp ? " · NPWP " + esc(company.npwp) : ""}</div></div>
    <div class="meta" style="text-align:right">Dicetak: ${dt(new Date().toISOString())}</div>
  </div>
  <div class="title">${esc(title)}</div><div class="sub">${esc(sub)}</div>`;
}

const STYLE = `<style>
  *{box-sizing:border-box;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif}
  body{margin:0;padding:24px 28px;color:#0f172a}
  .hd{display:flex;justify-content:space-between;border-bottom:3px solid #0e7490;padding-bottom:10px}
  .co{font-size:18px;font-weight:800;color:#13284b}
  .meta{font-size:11px;color:#64748b}
  .title{text-align:center;font-size:16px;font-weight:800;margin-top:14px}
  .sub{text-align:center;font-size:12px;color:#64748b;margin-bottom:12px}
  table{width:100%;border-collapse:collapse;font-size:12px;margin-top:8px}
  th{background:#0e7490;color:#fff;padding:7px 9px;text-align:left}
  td{border:1px solid #cbd5e1;padding:6px 9px}
  .r{text-align:right}.b{font-weight:700}
  tfoot td{background:#f1f5f9;font-weight:800}
  @media print{body{padding:0}@page{margin:12mm}}
</style>`;

function openPrint(html: string) {
  const w = window.open("", "_blank", "width=900,height=1000");
  if (!w) { alert("Mohon izinkan pop-up untuk mencetak."); return; }
  w.document.write(`<!doctype html><html><head><meta charset="utf-8">${STYLE}</head><body>${html}
    <script>window.onload=function(){setTimeout(function(){window.print()},250)}</script></body></html>`);
  w.document.close();
}

/** Cetak Kartu Stok (PDF via dialog cetak browser). */
export function printStockCard(card: any, company: any) {
  const layers = (card.layers ?? []).map((l: any) => `<tr><td>${l.seq}</td><td>${dt(l.date)}</td><td>${esc(l.ref ?? "-")}</td><td class="r">${num(l.qty)}</td><td class="r">${idr(l.unitCost)}</td><td class="r">${idr(l.value)}</td></tr>`).join("");
  const moves = (card.movements ?? []).map((m: any) => `<tr><td>${dt(m.date)}</td><td>${esc(m.note ?? m.type)}</td><td class="r">${m.inQty ? num(m.inQty) : ""}</td><td class="r">${m.outQty ? num(m.outQty) : ""}</td><td class="r">${m.value != null ? idr(m.value) : "-"}</td><td class="r">${num(m.balanceQty)}</td><td class="r">${m.balanceValue != null ? idr(m.balanceValue) : "-"}</td></tr>`).join("");
  openPrint(`${head(company, "KARTU STOK", `${esc(card.product?.name)} (${esc(card.product?.sku)}) · ${esc(card.warehouse?.name)}`)}
    <p style="font-size:12px">Saldo: <b>${num(card.summary.totalQty)}</b> · Nilai Persediaan: <b>${idr(card.summary.totalValue)}</b> · Rata-rata HPP: <b>${idr(card.summary.avgCost)}</b></p>
    <h3 style="font-size:13px;margin:12px 0 2px">Lapisan Biaya Aktif</h3>
    <table><thead><tr><th>#</th><th>Tanggal</th><th>Sumber</th><th class="r">Qty Sisa</th><th class="r">HPP/unit</th><th class="r">Nilai</th></tr></thead><tbody>${layers || '<tr><td colspan="6">-</td></tr>'}</tbody></table>
    <h3 style="font-size:13px;margin:14px 0 2px">Pergerakan Stok & Nilai</h3>
    <table><thead><tr><th>Tanggal</th><th>Keterangan</th><th class="r">Masuk</th><th class="r">Keluar</th><th class="r">Nilai HPP</th><th class="r">Saldo Qty</th><th class="r">Saldo Nilai</th></tr></thead><tbody>${moves}</tbody></table>`);
}

/** Cetak Laporan Nilai Persediaan (PDF). */
export function printValuation(data: any, company: any) {
  const rows = data.rows.map((r: any, i: number) => `<tr><td>${i + 1}</td><td>${esc(r.sku)}</td><td>${esc(r.name)}</td><td class="r">${num(r.qty)} ${esc(r.uom)}</td><td class="r">${idr(r.avgCost)}</td><td class="r b">${idr(r.value)}</td></tr>`).join("");
  openPrint(`${head(company, "LAPORAN NILAI PERSEDIAAN", "Lampiran Neraca · valuasi perpetual (FIFO/LIFO/AVERAGE)")}
    <table><thead><tr><th>#</th><th>SKU</th><th>Produk</th><th class="r">Qty</th><th class="r">HPP/unit</th><th class="r">Nilai</th></tr></thead>
    <tbody>${rows}</tbody>
    <tfoot><tr><td colspan="5" class="r">TOTAL NILAI PERSEDIAAN (${data.productCount} produk)</td><td class="r">${idr(data.grandTotal)}</td></tr></tfoot></table>`);
}

/** Unduh data sebagai CSV (dibuka Excel). */
export function downloadCSV(filename: string, headers: string[], rows: (string | number)[][]) {
  const all = headers.length ? [headers, ...rows] : rows;
  const csv = all
    .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
    .join("\r\n");
  const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8;" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}
