# ERP Distribusi (Fresh Build)

Sistem ERP Distribusi/Trading multi-cabang, multi-gudang dengan akuntansi PSAK.
Dibangun fresh sesuai stack quotation **008/QUO-ZMI/JUN/2026**.

## Stack

| Layer | Teknologi |
|-------|-----------|
| Backend | Node.js + TypeScript + Express + Prisma |
| Database | PostgreSQL 16 |
| Cache (siap) | Redis |
| Frontend | React + Vite + TypeScript + TailwindCSS |
| State/Data | Zustand + TanStack Query |
| Auth | JWT (access + refresh) + RBAC |

## Modul (foundation build)

- **Auth & RBAC** — login, role/permission, audit log
- **Master Data** — produk, kategori, satuan (UoM), pelanggan, vendor, gudang
- **Inventori** — saldo stok per gudang, mutasi/kartu stok
- **Penjualan** — sales order → konfirmasi → faktur (AR)
- **Pembelian** — purchase order → penerimaan (GR) → tagihan (AP)
- **Keuangan** — Chart of Accounts, jurnal otomatis, buku besar
- **Dashboard & Laporan** — KPI ringkas

> Roadmap modul lanjutan (Logistik/GPS, RMA, Pajak/Coretax, Aset, Credit Scoring, Legal/EWS, CRM/Loyalty, SFA, Portal Mitra, BI, Mobile Flutter) ada di `docs/ROADMAP.md`.

## Menjalankan

```bash
./start-dev.sh            # jalankan backend (:5001) + frontend (:5173)
```

Atau manual:

```bash
cd backend && npm install && npm run db:setup && npm run dev   # :5001
cd frontend && npm install && npm run dev                      # :5173
```

**Login default:** `admin` / `admin123`

## Database

PostgreSQL lokal, database `erp_fresh_db`. Konfigurasi di `backend/.env`.
