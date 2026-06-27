# ERP Distribusi — Mobile (Flutter)

Aplikasi mobile untuk tim lapangan, mengonsumsi API backend ERP Distribusi (`:5001`).

## Fitur
- **Login** (JWT) ke backend yang sama
- **Dashboard** — KPI penjualan, AR/AP, SO terbaru, EWS stok menipis
- **SFA** — kinerja salesman (target vs realisasi + komisi) & **check-in kunjungan**
- **Penjualan** — daftar Sales Order
- **Profil** — info user, hak akses, logout

## Pengguna & Role (menu menyesuaikan otomatis)
| Login | Role | Yang dilihat di mobile |
|-------|------|------------------------|
| `admin` / admin123 | admin | Semua: Dashboard, SFA (semua salesman), Penjualan (semua), Profil |
| `staff` / staff123 | staff | Sama seperti admin (operasional) |
| `andi` / salesman123 | **salesman** | **Tanpa Dashboard.** SFA & Penjualan **hanya data miliknya**; check-in terkunci atas namanya |
| `siti` / salesman123 | salesman | idem (data Siti) |

> Pelanggan/supplier **bukan** pakai app ini — mereka pakai Portal Mitra terpisah di web (`/portal`).

## Menjalankan

Pastikan backend jalan (`cd ../backend && npm run dev`), lalu:

```bash
flutter pub get
flutter run                 # iOS sim / device / desktop → API di http://localhost:5001
```

### Android emulator
`localhost` di emulator menunjuk ke emulator itu sendiri, jadi arahkan ke host:

```bash
flutter run --dart-define=API_BASE=http://10.0.2.2:5001/api
```

### Build
```bash
flutter build apk            # Android
flutter build ios            # iOS (perlu Xcode)
flutter build web            # Web
```

## Konfigurasi
Base URL API di `lib/config.dart` (override via `--dart-define=API_BASE=...`).

## Struktur
- `lib/api.dart` — REST client + JWT
- `lib/auth.dart` — state auth (persist via shared_preferences)
- `lib/screens/` — login, home (bottom nav), dashboard, sfa, orders, profile
