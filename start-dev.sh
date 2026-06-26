#!/usr/bin/env bash
# Jalankan backend + frontend ERP Distribusi untuk development.
set -e
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "==> ERP Distribusi — dev startup"

# Backend
if [ ! -d "$ROOT/backend/node_modules" ]; then
  echo "==> Installing backend deps..."; (cd "$ROOT/backend" && npm install)
fi
echo "==> Prisma generate + migrate + seed..."
(cd "$ROOT/backend" && npx prisma generate && npx prisma migrate deploy && npm run db:seed) || \
  (cd "$ROOT/backend" && npx prisma migrate dev --name init && npm run db:seed)

# Frontend
if [ ! -d "$ROOT/frontend/node_modules" ]; then
  echo "==> Installing frontend deps..."; (cd "$ROOT/frontend" && npm install)
fi

echo "==> Starting backend (:5001) and frontend (:5173)..."
(cd "$ROOT/backend" && npm run dev) &
BACK_PID=$!
(cd "$ROOT/frontend" && npm run dev) &
FRONT_PID=$!

trap "kill $BACK_PID $FRONT_PID 2>/dev/null" EXIT
echo "==> Backend PID $BACK_PID | Frontend PID $FRONT_PID"
echo "==> Web:  http://localhost:5173   API: http://localhost:5001"
wait
