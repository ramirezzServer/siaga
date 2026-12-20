#!/usr/bin/env bash
# Uji asap Martin (ADR 0033): health, katalog berisi tepat lima sumber,
# TileJSON memuat lapisan dari komentar fungsi, tile tiap sumber bisa diambil,
# parameter `at` tidak valid menghasilkan tile kosong, dan Cache-Control per
# sumber. Dipakai `make tiles-smoke` (Compose), job CI database (data Jawa
# Barat asli), dan cek cluster di 2b-2.
# Pemakaian: scripts/tiles-smoke.sh [URL Martin]   (bawaan http://127.0.0.1:8084)
# TILES_REQUIRE_REGIONS=1 mewajibkan tile wilayah Bandung berisi (data wilayah
# Jawa Barat sudah diimpor).
set -uo pipefail
base="${1:-http://127.0.0.1:8084}"
base="${base%/}"
fail=0
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

ok() { echo "ok    $*"; }
bad() {
  echo "GAGAL $*" >&2
  fail=1
}

# get <path> → mencetak "<kode HTTP> <detik>"; isi di $tmp/body, header di $tmp/head.
get() {
  curl -sS -o "$tmp/body" -D "$tmp/head" -w '%{http_code} %{time_total}' --max-time 20 \
    -H 'Accept-Encoding: identity' "$base$1" 2>"$tmp/err" || echo "000 0"
}
header() { tr -d '\r' <"$tmp/head" | awk -v h="$1" 'tolower($0) ~ "^" tolower(h) ":" { sub(/^[^:]*:[ ]*/, ""); print; exit }'; }

# Tile Web Mercator yang memuat Bandung (107,6; -6,9) pada zoom tertentu.
tile() {
  python3 -c '
import math, sys
z = int(sys.argv[1]); lon, lat = 107.6, -6.9
n = 2 ** z; r = math.radians(lat)
print(f"{z}/{int((lon + 180) / 360 * n)}/{int((1 - math.log(math.tan(r) + 1 / math.cos(r)) / math.pi) / 2 * n)}")' "$1"
}

read -r code _ <<<"$(get /health)"
if [[ $code == 200 ]]; then ok "health"; else
  bad "health -> $code $(cat "$tmp/err" 2>/dev/null)"
  exit 1
fi

read -r code _ <<<"$(get /catalog)"
sources=$(python3 -c 'import json, sys; print(" ".join(sorted(json.load(open(sys.argv[1]))["tiles"])))' "$tmp/body" 2>/dev/null)
want="kejadian sungai terdampak titik_api wilayah"
if [[ $code == 200 && $sources == "$want" ]]; then ok "katalog: $sources"; else bad "katalog -> $code, sumber '$sources', ingin '$want'"; fi

declare -A layers=(
  [wilayah]="wilayah wilayah_label"
  [kejadian]="kejadian kejadian_area"
  [terdampak]="terdampak"
  [sungai]="sungai"
  [titik_api]="titik_api"
)
declare -A cache=(
  [wilayah]="public, max-age=86400"
  [kejadian]="public, max-age=30"
  [terdampak]="public, max-age=30"
  [sungai]="public, max-age=30"
  [titik_api]="public, max-age=30"
)
declare -A zoom=([wilayah]=12 [kejadian]=8 [terdampak]=9 [sungai]=9 [titik_api]=8)

for src in wilayah kejadian terdampak sungai titik_api; do
  read -r code _ <<<"$(get "/$src")"
  got=$(python3 -c 'import json, sys; print(" ".join(sorted(l["id"] for l in json.load(open(sys.argv[1])).get("vector_layers", []))))' "$tmp/body" 2>/dev/null)
  expected=$(tr ' ' '\n' <<<"${layers[$src]}" | sort | xargs)
  if [[ $code == 200 && $got == "$expected" ]]; then ok "TileJSON $src: $got"; else bad "TileJSON $src -> $code, lapisan '$got', ingin '$expected'"; fi

  xyz=$(tile "${zoom[$src]}")
  read -r code secs <<<"$(get "/$src/$xyz")"
  size=$(wc -c <"$tmp/body")
  cc=$(header cache-control)
  if [[ $code == 200 || $code == 204 ]]; then ok "tile $src/$xyz -> $code, $size byte, ${secs} dtk"; else bad "tile $src/$xyz -> $code"; fi
  if [[ $code == 200 && $cc != "${cache[$src]}" ]]; then bad "Cache-Control $src '$cc', ingin '${cache[$src]}'"; fi
  if [[ $src == wilayah && ${TILES_REQUIRE_REGIONS:-0} == 1 && ($code != 200 || $size -lt 1000) ]]; then
    bad "tile wilayah Bandung kosong atau terlalu kecil ($code, $size byte); data wilayah sudah diimpor?"
  fi
done

# Parameter at: waktu lampau yang valid diterima, nilai tidak valid = tile kosong.
xyz=$(tile 8)
read -r code _ <<<"$(get "/kejadian/$xyz?at=2026-01-01T00:00:00Z")"
if [[ $code == 200 || $code == 204 ]]; then ok "kejadian ?at=2026-01-01T00:00:00Z -> $code"; else bad "kejadian ?at waktu lampau -> $code"; fi
read -r code _ <<<"$(get "/kejadian/$xyz?at=bukan-waktu")"
if [[ $code == 204 ]]; then ok "kejadian ?at=bukan-waktu -> 204 (tile kosong)"; else bad "kejadian ?at=bukan-waktu -> $code, ingin 204"; fi

read -r code _ <<<"$(get /_/metrics)"
if [[ $code == 200 ]] && grep -q 'service="martin"' "$tmp/body"; then ok "metrik Prometheus /_/metrics"; else bad "metrik /_/metrics -> $code"; fi

if ((fail)); then
  echo "Martin: ada pemeriksaan yang GAGAL" >&2
  exit 1
fi
echo "Martin: semua pemeriksaan lulus"
