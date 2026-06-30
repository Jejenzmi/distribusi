# Operasional Produksi (VPS)

Produksi: **https://erp.zefin.id** — Docker compose di `/root/erp/deploy` (services: db postgres16, redis, minio, backend, web).

## Deploy ulang
```bash
# dari lokal (root proyek)
tar czf - --exclude=node_modules --exclude=.git backend frontend deploy \
  | ssh root@VPS 'tar xzf - -C /root/erp'
ssh root@VPS 'cd /root/erp/deploy && docker compose up -d --build backend web'
```
Migrasi Prisma jalan otomatis saat backend start (`migrate deploy`).
Seed RBAC (idempoten): `docker compose exec -T backend npx tsx scripts/seed-rbac.ts`.

## Secrets (TIDAK di git)
- `deploy/.env` — DB_PASSWORD, JWT_*, MINIO_* (hanya di VPS).
- Keystore APK rilis: `mobile/android/app/dbm-release.jks` + `mobile/android/key.properties`
  (backup di VPS `/root/erp/secrets`, root-only). **Wajib disimpan** untuk update aplikasi.

## Backup & monitoring (cron VPS)
- `backup.sh` → `/root/erp/backup.sh`, cron `30 3 * * *` (harian 03:30, retensi 7 hari di `/root/erp/backups`).
- `healthcheck.sh` → `/root/erp/healthcheck.sh`, cron `*/5 * * * *` (restart hanya layanan ERP bila `/api/health` ≠ 200).

### Restore database
```bash
gunzip -c /root/erp/backups/erp-YYYYMMDD-HHMM.sql.gz \
  | docker compose exec -T db psql -U erp -d erp
```

## Test
`cd backend && npm test` (vitest — logika harga & promo). `npx tsc --noEmit` harus 0 error.
