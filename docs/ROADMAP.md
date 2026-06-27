# Roadmap Modul — ERP Distribusi

Status fondasi (build awal) vs cakupan penuh quotation 008/QUO-ZMI/JUN/2026.

## ✅ Sudah jadi (foundation build, runnable)

| Modul | Status | Catatan |
|-------|--------|---------|
| Auth & RBAC | ✅ | JWT access+refresh, role admin/staff, permission catalog |
| Audit Log | ✅ | Tercatat di setiap CREATE/UPDATE/CONFIRM/RECEIVE/PAY |
| Master Data | ✅ | Produk, Kategori, UoM, Pelanggan, Vendor, Cabang, Gudang |
| Inventori | ✅ | Saldo per gudang, kartu stok, adjustment, EWS stok menipis |
| Penjualan (O2C) | ✅ | SO → konfirmasi → stok keluar + Faktur AR + jurnal otomatis |
| Pembelian (P2P) | ✅ | PO → terima → stok masuk + Tagihan AP + jurnal otomatis |
| Manajemen Retur (RMA) | ✅ | Retur dari faktur → QC → nota kredit + stok masuk + jurnal balik + pengurang AR |
| Logistik & Ekspedisi | ✅ | Surat jalan dari SO → dispatch → tracking GPS (peta OSM) → POD bukti terima |
| CRM & Loyalty | ✅ | Pipeline lead (NEW→WON/LOST), konversi lead→pelanggan, poin loyalty otomatis saat penjualan + redeem + tier |
| SFA & Salesman | ✅ | Master salesman, target bulanan, kunjungan/check-in, performance realisasi vs target + komisi (atribusi SO ke salesman) |
| Legal & Kemitraan (EWS) | ✅ | Repositori dokumen legal, Early Warning System masa berlaku (expired/H-7/H-30/H-90), perpanjangan, widget di dashboard |
| Pajak (e-Faktur/Coretax) | ✅ | NSFP, faktur keluaran/masukan, rekap SPT Masa PPN, export XML Coretax DJP |
| Manajemen Risiko | ✅ | Credit scoring (utilisasi+tunggakan), klasifikasi risiko, enforcement limit kredit saat konfirmasi SO |
| Manajemen Aset | ✅ | Aset tetap, penyusutan garis lurus otomatis → jurnal, jadwal perawatan, pelepasan aset |
| Keuangan | ✅ | COA, jurnal otomatis berimbang, buku besar/neraca saldo, AR/AP + pembayaran, nota kredit |
| Dashboard & BI ringkas | ✅ | KPI penjualan, AR/AP, stok menipis, SO terbaru |
| Portal Mitra | ✅ | Self-service login terpisah (token isolated) — pelanggan/vendor lihat pesanan, faktur, pengiriman, poin mereka sendiri |
| Multi-cabang + Transfer Barang | ✅ | 18 cabang + gudang, outlet per-channel (8 segmen); permintaan cabang→pusat → approve → kirim → terima, dengan akuntansi **Persediaan Dalam Perjalanan** (goods-in-transit) |
| Satuan Berjenjang (Multi-UoM) | ✅ | Konversi Karton⊃Box⊃Botol⊃Satuan per produk; valuasi & retur dihitung ke satuan dasar (retur kemasan campur dinilai benar) |
| Mobile native | ✅ | GPS device (geolocator) + Kamera (image_picker) di check-in + Leaflet (flutter_map) live tracking pengiriman |
| Buka / Tutup Buku | ✅ | Tutup periode → jurnal penutup ke Laba Ditahan, periode terkunci (posting ditolak), snapshot neraca saldo cut-off immutable, buka kembali utk koreksi |
| UX: master dinamis + dialog | ✅ | Master Satuan(UoM) & Kategori bisa di-create; ConfirmDialog menarik + konfirmasi logout |
| Retur ke Vendor (Nota Debit) | ✅ | Retur PO diterima → nota debit + stok keluar + kurangi hutang + jurnal balik |
| UoM wiring Jual/Beli/Transfer | ✅ | Pilih kemasan per item → konversi ke satuan dasar di semua transaksi |
| BI lanjutan | ✅ | Tren penjualan, top produk, per-segmen outlet, AR aging, perputaran stok |
| WMS bin/putaway | ✅ | Bin (Zona/Rak), putaway dgn batas alokasi, panduan picking (locate) |
| **Mobile App (Flutter)** | ✅ | App lapangan di `mobile/` — login JWT, dashboard KPI, SFA (kinerja + check-in kunjungan), penjualan, profil |

## 🔜 Belum dibuat (penyempurnaan)

| Modul | Prioritas | Ringkas kebutuhan |
|-------|-----------|-------------------|
| Gudang (WMS) lanjutan | Sedang | Zona/Rak/Bin, putaway, picking per DO, QC penerimaan |
| Laporan & BI lengkap | Rendah | Data warehouse, forecasting, export PDF/Excel terjadwal |
| Mobile — modul lanjutan | Sedang | Approval, logistik/tracking, portal mitra di mobile |

## Catatan arsitektur

- Setiap transaksi memicu **jurnal otomatis** (`services/accounting.ts`) + **audit log** (`lib/audit.ts`).
- Posting jurnal selalu divalidasi **balance** (debit = kredit) sebelum commit.
- Pergerakan stok terpusat di `services/inventory.ts` (atomic, anti-stok-negatif).
- Penomoran dokumen atomic via `DocSequence` (`lib/sequence.ts`).
- Pola modul baru: tambah model di `schema.prisma` → service (jika ada posting) → `modules/<nama>.ts` → daftarkan di `routes.ts` → halaman di `frontend/src/pages`.
