#!/usr/bin/env bash
# Backup harian database ERP (pg_dump) + retensi 7 hari.
# Dipasang di VPS sebagai /root/erp/backup.sh, dijadwalkan cron 03:30.
set -euo pipefail
DIR=/root/erp/backups
TS=$(date +%Y%m%d-%H%M)
cd /root/erp/deploy
docker compose exec -T db pg_dump -U erp -d erp | gzip > "$DIR/erp-$TS.sql.gz"
find "$DIR" -name 'erp-*.sql.gz' -mtime +7 -delete
echo "$(date '+%F %T') backup ok: erp-$TS.sql.gz ($(du -h "$DIR/erp-$TS.sql.gz" | cut -f1))"
