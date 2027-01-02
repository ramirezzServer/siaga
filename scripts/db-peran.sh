#!/usr/bin/env bash
# Menyamakan role, skema, dan password database dengan .env (ADR 0047). Skrip
# bootstrap di image hanya jalan saat volume masih kosong, jadi database yang
# sudah ada butuh ini setiap kali ada role baru. Aman diulang; data tidak disentuh.
# Dipanggil make up, make publik, dan make db-pulih.
set -euo pipefail
p=${1:-$(docker compose -f deploy/compose/compose.lite.yaml --env-file .env ps -q postgres)}
[[ -n "$p" ]] || {
  echo "PostgreSQL belum jalan. Jalankan make up." >&2
  exit 1
}
# shellcheck disable=SC2016 # variabelnya milik container
docker exec "$p" bash -euc '
  for f in 002_roles 003_schemas; do
    psql -Xq -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f "/docker-entrypoint-initdb.d/$f.sql" 2> >(grep -v "already exists, skipping" >&2)
  done
  bash /docker-entrypoint-initdb.d/900_login_roles.sh >/dev/null'
echo "Role dan skema database sesuai dengan .env."
