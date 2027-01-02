#!/usr/bin/env bash
# Uji asap image layanan: setiap binary Go bisa dijalankan di image distroless,
# core-api menjawab health check tanpa jaringan, user bukan root, dan folder
# migrasi ikut di image geo-processor.
# Pemakaian: scripts/image-smoke.sh [--ingest <image>] [--geo <image>] [--core <image>] [--realtime <image>] [--alert <image>]
# (minimal satu; job CI menguji tiap layanan di job matrix sendiri).
set -euo pipefail
ingest="" geo="" core="" realtime="" alert=""
while (($#)); do
  case "$1" in
    --ingest) ingest="${2:?}"; shift 2 ;;
    --geo) geo="${2:?}"; shift 2 ;;
    --core) core="${2:?}"; shift 2 ;;
    --realtime) realtime="${2:?}"; shift 2 ;;
    --alert) alert="${2:?}"; shift 2 ;;
    *) echo "argumen tidak dikenal: $1" >&2; exit 2 ;;
  esac
done
[[ -n "$ingest$geo$core$realtime$alert" ]] || { echo "pemakaian: $0 [--ingest <image>] [--geo <image>] [--core <image>] [--realtime <image>] [--alert <image>]" >&2; exit 2; }
fail=0

# expect <deskripsi> <pola keluaran> <image> <entrypoint> [argumen...]
# Kode keluar diabaikan (misal -h), yang dicek isi keluarannya.
expect() {
  local desc="$1" pattern="$2" image="$3" entry="$4"
  shift 4
  local out
  out=$(docker run --rm --network none --read-only --entrypoint "$entry" "$image" "$@" 2>&1 || true)
  if grep -qE -- "$pattern" <<<"$out"; then
    echo "ok    $desc"
  else
    echo "GAGAL $desc: keluaran tidak memuat /$pattern/" >&2
    sed 's/^/      /' <<<"$out" | head -20 >&2
    fail=1
  fi
}

if [[ -n "$ingest" ]]; then
  expect "ingest -h"                 '-once'        "$ingest" /usr/local/bin/ingest -h
  expect "archive tanpa subperintah" 'verify'       "$ingest" /usr/local/bin/archive
  expect "replay -h"                 '-connectors'  "$ingest" /usr/local/bin/replay -h
  expect "backfill openaq -h"        '-stations'    "$ingest" /usr/local/bin/backfill openaq -h
fi
if [[ -n "$geo" ]]; then
  expect "geo-processor tanpa env"   'DATABASE_URL' "$geo"    /usr/local/bin/geo-processor
  expect "import-regions -h"         '-province'    "$geo"    /usr/local/bin/import-regions -h
  expect "goose -version"            'v3\.[0-9]+'   "$geo"    /usr/local/bin/goose -version
fi

if [[ -n "$realtime" ]]; then
  # Tanpa NATS: proses tetap hidup dan berhenti bersih saat SIGTERM.
  cid=$(docker run -d --network none --read-only "$realtime")
  sleep 2
  docker stop -t 15 "$cid" >/dev/null
  code=$(docker inspect -f '{{.State.ExitCode}}' "$cid")
  logs=$(docker logs "$cid" 2>&1)
  if [[ "$code" == 0 ]] && grep -q "realtime-gateway berhenti" <<<"$logs"; then
    echo "ok    realtime-gateway hidup tanpa NATS dan berhenti bersih"
  else
    echo "GAGAL realtime-gateway: kode keluar $code" >&2
    tail -20 <<<"$logs" >&2
    fail=1
  fi
  docker rm -f "$cid" >/dev/null
fi

if [[ -n "$alert" ]]; then
  # Tanpa NATS: proses tetap hidup dan berhenti bersih saat SIGTERM.
  cid=$(docker run -d --network none --read-only -e DATABASE_URL=postgres://uji@127.0.0.1:1/uji "$alert")
  sleep 2
  docker stop -t 15 "$cid" >/dev/null
  code=$(docker inspect -f '{{.State.ExitCode}}' "$cid")
  logs=$(docker logs "$cid" 2>&1)
  if [[ "$code" == 0 ]] && grep -q "alert-engine berhenti" <<<"$logs"; then
    echo "ok    alert-engine hidup tanpa NATS dan database, lalu berhenti bersih"
  else
    echo "GAGAL alert-engine: kode keluar $code" >&2
    tail -20 <<<"$logs" >&2
    fail=1
  fi
  docker rm -f "$cid" >/dev/null
fi

if [[ -n "$core" ]]; then
  expect "core-api tanpa env"        'DATABASE_URL' "$core"   /nodejs/bin/node dist/main.js
  # Tanpa jaringan dan database: proses tetap hidup (healthz 200) tetapi belum
  # siap (readyz 503), dan berhenti bersih saat SIGTERM.
  cid=$(docker run -d --network none --read-only --tmpfs /tmp \
    -e DATABASE_URL="postgres://uji:uji@database.invalid:5432/uji" "$core")
  probe='const s=async(p)=>(await fetch("http://127.0.0.1:8083"+p)).status;console.log(await s("/healthz"),await s("/readyz"))'
  out=""
  for _ in $(seq 20); do
    out=$(docker exec "$cid" /nodejs/bin/node --input-type=module -e "$probe" 2>/dev/null || true)
    [[ -n "$out" ]] && break
    sleep 1
  done
  docker stop -t 15 "$cid" >/dev/null
  code=$(docker inspect -f '{{.State.ExitCode}}' "$cid")
  # Nest mengirim ulang SIGTERM ke prosesnya setelah beres: 143, bukan 137 (SIGKILL).
  if [[ "$out" == "200 503" && "$code" =~ ^(0|143)$ ]]; then
    echo "ok    core-api healthz 200, readyz 503 tanpa database, berhenti bersih ($code)"
  else
    echo "GAGAL core-api: healthz/readyz '$out' (harus '200 503'), kode keluar $code" >&2
    docker logs "$cid" 2>&1 | tail -20 >&2
    fail=1
  fi
  docker rm -f "$cid" >/dev/null
fi

for image in $ingest $geo $core $realtime $alert; do
  user=$(docker image inspect -f '{{.Config.User}}' "$image")
  if [[ "$user" == "65532:65532" ]]; then
    echo "ok    user $user ($image)"
  else
    echo "GAGAL user image $image = '$user', harus 65532:65532" >&2
    fail=1
  fi
done

if [[ -z "$geo" ]]; then exit "$fail"; fi

# Folder migrasi di image harus sama persis dengan repo.
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cid=$(docker create "$geo")
docker cp -q "$cid:/migrations" "$tmp/migrations"
docker cp -q "$cid:/migrations-akun" "$tmp/migrations-akun"
docker rm -f "$cid" >/dev/null
root=$(git rev-parse --show-toplevel)
if diff -r "$root/services/geo-processor/migrations" "$tmp/migrations" >/dev/null; then
  echo "ok    /migrations ($(find "$tmp/migrations" -name '*.sql' | wc -l) file)"
else
  echo "GAGAL /migrations di image berbeda dengan services/geo-processor/migrations" >&2
  fail=1
fi
if diff -r "$root/infra/db/migrations" "$tmp/migrations-akun" >/dev/null; then
  echo "ok    /migrations-akun"
else
  echo "GAGAL /migrations-akun di image berbeda dengan infra/db/migrations" >&2
  fail=1
fi
exit "$fail"
