#!/usr/bin/env bash
# Healthcheck ERP — restart HANYA layanan ERP bila tumbang (tidak menyentuh layanan lain).
# Dipasang di VPS sebagai /root/erp/healthcheck.sh, dijadwalkan cron tiap 5 menit.
URL=https://erp.zefin.id/api/health
code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "$URL" || echo 000)
if [ "$code" != "200" ]; then
  echo "$(date '+%F %T') ERP DOWN (http $code) -> restart backend+web"
  cd /root/erp/deploy && docker compose restart backend web
else
  echo "$(date '+%F %T') ERP OK ($code)"
fi
