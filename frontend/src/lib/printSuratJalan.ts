/** Buka jendela cetak Surat Jalan (A4) dari data shipment + profil perusahaan. */
export function printSuratJalan(s: any, company: any) {
  const fmt = (n: any) => Number(n ?? 0).toLocaleString("id-ID");
  const date = s.createdAt ? new Date(s.createdAt).toLocaleDateString("id-ID", { day: "2-digit", month: "long", year: "numeric" }) : "-";
  const items = (s.salesOrder?.items ?? [])
    .map(
      (it: any, i: number) => `<tr>
        <td style="text-align:center">${i + 1}</td>
        <td>${esc(it.product?.sku ?? "")}</td>
        <td>${esc(it.product?.name ?? "")}</td>
        <td style="text-align:right">${fmt(it.qty)}</td>
        <td></td>
      </tr>`,
    )
    .join("");

  const html = `<!doctype html><html lang="id"><head><meta charset="utf-8"><title>Surat Jalan ${esc(s.number)}</title>
<style>
  *{box-sizing:border-box;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif}
  body{margin:0;color:#0f172a;padding:28px 32px}
  .top{display:flex;justify-content:space-between;border-bottom:3px solid #0e7490;padding-bottom:12px}
  .co{font-size:20px;font-weight:800;color:#13284b;letter-spacing:.5px}
  .co small{display:block;font-size:11px;font-weight:600;color:#0e7490;letter-spacing:1px}
  .meta{font-size:12px;color:#475569;line-height:1.5}
  .title{text-align:center;font-size:18px;font-weight:800;letter-spacing:2px;margin:18px 0 4px}
  .docno{text-align:center;font-size:13px;color:#475569;margin-bottom:18px}
  .party{display:flex;justify-content:space-between;font-size:13px;margin-bottom:14px}
  .party b{display:block;color:#13284b}
  table{width:100%;border-collapse:collapse;font-size:13px;margin-top:6px}
  th{background:#0e7490;color:#fff;padding:8px 10px;text-align:left;font-size:12px}
  td{border:1px solid #cbd5e1;padding:8px 10px}
  .sign{display:flex;justify-content:space-between;margin-top:40px;text-align:center;font-size:12px}
  .sign div{width:30%}
  .sign .line{margin-top:64px;border-top:1px solid #475569;padding-top:4px}
  .note{font-size:11px;color:#64748b;margin-top:24px}
  @media print{body{padding:0}@page{margin:14mm}}
</style></head><body>
  <div class="top">
    <div class="co">${esc(company?.companyName ?? "PT Distriversa Buanamas")}<small>DISTRIVERSA BUANAMAS</small>
      <div class="meta" style="margin-top:6px;font-weight:400">${esc(company?.address ?? "")}<br>${[company?.phone, company?.email].filter(Boolean).map(esc).join(" · ")}${company?.npwp ? "<br>NPWP: " + esc(company.npwp) : ""}</div>
    </div>
    <div class="meta" style="text-align:right">
      <div><b>Tanggal:</b> ${date}</div>
      <div><b>No. Order:</b> ${esc(s.salesOrder?.number ?? "-")}</div>
      <div><b>Driver:</b> ${esc(s.driverName ?? "-")}</div>
      <div><b>Kendaraan:</b> ${esc(s.vehicleNo ?? "-")}</div>
    </div>
  </div>

  <div class="title">SURAT JALAN</div>
  <div class="docno">${esc(s.number)}</div>

  <div class="party">
    <div>Kepada Yth,<b>${esc(s.customer?.name ?? "-")}</b>${esc(s.customer?.address ?? "")}</div>
    <div style="text-align:right">Status<b>${esc(statusLabel(s.status))}</b></div>
  </div>

  <table>
    <thead><tr><th style="width:36px">No</th><th style="width:110px">SKU</th><th>Nama Barang</th><th style="width:90px;text-align:right">Jumlah</th><th style="width:120px">Keterangan</th></tr></thead>
    <tbody>${items || '<tr><td colspan="5" style="text-align:center;color:#94a3b8">Tidak ada item</td></tr>'}</tbody>
  </table>

  <div class="sign">
    <div>Hormat Kami,<div class="line">( Petugas Gudang )</div></div>
    <div>Pengirim,<div class="line">( ${esc(s.driverName ?? "Driver")} )</div></div>
    <div>Penerima,<div class="line">( ${esc(s.podReceiver ?? "..............")} )</div></div>
  </div>

  <div class="note">Barang telah diterima dalam keadaan baik dan cukup. Dokumen ini sah tanpa tanda tangan basah bila disertai bukti terima elektronik (POD).</div>
  <script>window.onload=function(){setTimeout(function(){window.print()},250)}</script>
</body></html>`;

  const w = window.open("", "_blank", "width=820,height=920");
  if (!w) { alert("Mohon izinkan pop-up untuk mencetak Surat Jalan."); return; }
  w.document.write(html);
  w.document.close();
}

function esc(s: any): string {
  return String(s ?? "").replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" }[c]!));
}
function statusLabel(s: string): string {
  return ({ PENDING: "Belum Kirim", IN_TRANSIT: "Dalam Perjalanan", DELIVERED: "Terkirim" } as Record<string, string>)[s] ?? s;
}
