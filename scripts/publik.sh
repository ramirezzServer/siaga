#!/usr/bin/env bash
# Menayangkan backend SIAGA dari laptop (ADR 0044, docs/deploy-backend.md).
#
#   setup  sekali: login Cloudflare, tunnel, Worker pintu, lalu .env diisi
#   up     jalankan profil publik di Compose
#   check  periksa jalur publik dari luar
#   down   hentikan profil publik, data store tetap jalan
#
# Dipanggil lewat make (publik-setup, publik, publik-check, publik-down), yang
# juga mengekspor isi .env.
set -euo pipefail

WRANGLER=${WRANGLER:-pnpm dlx wrangler@4.177.0}
NAMA_TUNNEL=${NAMA_TUNNEL:-siaga-laptop}
API=${CLOUDFLARE_API:-https://api.cloudflare.com/client/v4}
LAYANAN=(migrasi geo-processor ingest core-api realtime-gateway cloudflared)
compose() { docker compose -f deploy/compose/compose.lite.yaml --env-file .env --profile publik "$@"; }

[[ -f .env ]] || {
  echo "Jalankan dari root repo setelah make env (.env tidak ditemukan)." >&2
  exit 1
}

# isi_env NAMA NILAI mengganti atau menambah satu baris .env tanpa mencetak nilainya.
isi_env() {
  NAMA=$1 NILAI=$2 python3 - <<'PY'
import os, re
nama, nilai = os.environ["NAMA"], os.environ["NILAI"]
teks = open(".env").read()
baris = f"{nama}={nilai}"
pola = re.compile(rf"^{re.escape(nama)}=.*$", re.M)
teks = pola.sub(lambda _: baris, teks) if pola.search(teks) else teks.rstrip("\n") + f"\n{baris}\n"
with open(".env", "w") as f:
    f.write(teks)
PY
}

# Token tunnel adalah base64 dari {"a": akun, "t": id tunnel, "s": rahasia}.
id_tunnel() {
  TOKEN=$1 python3 - <<'PY'
import base64, json, os, sys
try:
    t = os.environ["TOKEN"]
    print(json.loads(base64.b64decode(t + "=" * (-len(t) % 4)))["t"])
except Exception:
    sys.exit("Token tunnel tidak bisa dibaca; salin ulang seluruhnya (diawali eyJ).")
PY
}

# cf METODE JALUR [BODY]: API Cloudflare dengan sesi wrangler. Token lewat stdin
# curl, jadi tidak terlihat di daftar proses.
cf() {
  printf 'header = "Authorization: Bearer %s"\n' "$TOKEN_CF" |
    curl -sS -m 30 -K - -X "$1" -H 'Content-Type: application/json' ${3:+--data "$3"} "$API$2"
}
# ambil EKSPRESI membaca JSON Cloudflare dari stdin; gagal bila success=false.
ambil() {
  EKSPRESI=$1 python3 -c '
import json, os, sys
try:
    d = json.load(sys.stdin)
except ValueError:
    sys.exit("jawaban Cloudflare bukan JSON")
if not d.get("success"):
    sys.exit("; ".join(e.get("message", "?") for e in d.get("errors", [])) or "ditolak")
r = d["result"]
print(eval(os.environ["EKSPRESI"], {"r": r}) or "")'
}

buat_tunnel() {
  local akun id hasil
  TOKEN_CF=$($WRANGLER auth token --json 2>/dev/null |
    python3 -c 'import json,sys; t=sys.stdin.read(); print(json.loads(t[t.index("{"):])["token"])') || return 1
  hasil=$(cf GET /accounts | ambil '"\n".join(a["id"] + " " + a["name"] for a in r)') || return 1
  akun=${CLOUDFLARE_ACCOUNT_ID:-}
  if [[ -z "$akun" ]]; then
    if [[ $(grep -c . <<<"$hasil") != 1 ]]; then
      echo "Ada lebih dari satu akun Cloudflare:" >&2
      echo "$hasil" >&2
      echo "Ulangi dengan: CLOUDFLARE_ACCOUNT_ID=<id> make publik-setup" >&2
      exit 1
    fi
    akun=${hasil%% *}
  fi
  id=$(cf GET "/accounts/$akun/cfd_tunnel?name=$NAMA_TUNNEL&is_deleted=false" |
    ambil 'r[0]["id"] if r else ""') || return 1
  if [[ -z "$id" ]]; then
    id=$(cf POST "/accounts/$akun/cfd_tunnel" "{\"name\":\"$NAMA_TUNNEL\",\"config_src\":\"cloudflare\"}" |
      ambil 'r["id"]') || return 1
    echo "Tunnel $NAMA_TUNNEL dibuat."
  else
    echo "Tunnel $NAMA_TUNNEL sudah ada, dipakai lagi."
  fi
  TUNNEL_TOKEN=$(cf GET "/accounts/$akun/cfd_tunnel/$id/token" | ambil r) || return 1
}

setup() {
  local id keluaran url
  echo "== 1/3 login Cloudflare"
  if ! $WRANGLER whoami --json >/dev/null 2>&1; then
    echo "Browser akan terbuka. Masuk ke akun Cloudflare-mu, lalu pilih Allow."
    $WRANGLER login
  fi

  echo "== 2/3 tunnel"
  if [[ -n "${TUNNEL_TOKEN:-}" ]]; then
    echo "TUNNEL_TOKEN di .env sudah terisi, dipakai."
  elif ! buat_tunnel; then
    echo
    echo "Tunnel tidak bisa dibuat otomatis. Buat lewat web:"
    echo "  dash.cloudflare.com > Networking > Tunnels > Create, nama $NAMA_TUNNEL, pilih Docker."
    echo "Salin token panjang yang diawali eyJ (isian terlihat supaya bisa dicek)."
    read -rp "Token tunnel: " TUNNEL_TOKEN
    TUNNEL_TOKEN=$(tr -d '[:space:]' <<<"$TUNNEL_TOKEN")
  fi
  id=$(id_tunnel "$TUNNEL_TOKEN")
  isi_env TUNNEL_TOKEN "$TUNNEL_TOKEN"

  echo "== 3/3 pasang Worker pintu"
  sed "s/\"TUNNEL_ID\"/\"$id\"/" apps/pintu/wrangler.jsonc >apps/pintu/wrangler.laptop.jsonc
  keluaran=$(mktemp)
  # shellcheck disable=SC2064
  trap "rm -f '$keluaran'" EXIT
  # Akun baru ditanya nama subdomain workers.dev di sini, jadi stdin tetap terminal.
  WRANGLER_OUTPUT_FILE_PATH=$keluaran $WRANGLER deploy --config apps/pintu/wrangler.laptop.jsonc
  url=$(grep -oE 'https://[A-Za-z0-9.-]+\.workers\.dev' "$keluaran" | head -1 || true)
  if [[ -z "$url" ]]; then
    read -rp "Tempel alamat https://….workers.dev yang tampil di atas: " url
    url=$(tr -d '[:space:]' <<<"$url")
  fi
  isi_env PINTU_URL "${url%/}"
  echo
  echo "Alamat backend: ${url%/}"
  echo "Berikutnya: make publik, lalu make publik-check"
}

up() {
  local p nama bentrok=0
  if [[ -z "${TUNNEL_TOKEN:-}" ]]; then
    echo "TUNNEL_TOKEN kosong di .env. Jalankan sekali: make publik-setup" >&2
    exit 1
  fi
  # Dua ingest di satu IP menghabiskan kuota BMKG (HTTP 429), dan dua
  # geo-processor berebut pesan, jadi proses `make ...` harus berhenti dulu.
  for p in 8081:ingest 8082:geo 8083:core 8085:realtime; do
    nama=${p#*:}
    if curl -s -o /dev/null -m 2 "http://127.0.0.1:${p%%:*}/healthz" &&
      [[ -z "$(docker ps -q --filter "publish=${p%%:*}")" ]]; then
      echo "make $nama masih jalan di port ${p%%:*}. Hentikan dulu (Ctrl+C di terminalnya)." >&2
      bentrok=1
    fi
  done
  ((bentrok == 0)) || exit 1
  if [[ "${OTEL_EXPORTER_OTLP_ENDPOINT:-}" == *127.0.0.1* || "${OTEL_EXPORTER_OTLP_ENDPOINT:-}" == *localhost* ]]; then
    echo "Catatan: telemetri menunjuk ke laptop dan tidak terjangkau dari container; pakai Grafana Cloud."
  fi
  if [[ -z "${WEB_ORIGIN:-}" ]]; then
    echo "Catatan: WEB_ORIGIN kosong, jadi siaran langsung menolak web di internet sampai diisi."
  fi
  compose pull "${LAYANAN[@]}"
  compose up -d --build --wait postgres nats garage cadangan
  # Tanpa --wait: migrasi selesai lalu berhenti, yang dianggap gagal oleh --wait.
  compose up -d "${LAYANAN[@]}"
  echo "Menyala. Tunggu ±30 detik, lalu: make publik-check"
}

down() {
  compose rm -sf "${LAYANAN[@]}"
  echo "Tidak tayang lagi. Web menampilkan data contoh sampai make publik dijalankan."
}

check() {
  local gagal=0 url=${PINTU_URL:-} kode isi sehat baris
  lulus() { echo "  ok     $1"; }
  salah() {
    echo "  GAGAL  $1"
    echo "         $2"
    gagal=1
  }
  http() { curl -s -o /dev/null -m 15 -w '%{http_code}' "$@" 2>/dev/null || true; }

  if [[ -z "$url" ]]; then
    echo "PINTU_URL kosong di .env. Jalankan sekali: make publik-setup" >&2
    exit 1
  fi
  sehat=$(docker inspect -f '{{.State.Health.Status}}' "$(compose ps -q cloudflared)" 2>/dev/null || true)
  if [[ "$sehat" == healthy ]]; then
    lulus "tunnel tersambung ke Cloudflare"
  else
    salah "tunnel belum tersambung (${sehat:-tidak jalan})" \
      "Jaringan mungkin memblokir UDP 7844 (sering di Wi-Fi kampus); coba paket data. Log: docker logs siaga-cloudflared-1"
  fi
  kode=$(http "$url/v1/hazards?limit=1")
  if [[ "$kode" == 200 ]]; then
    lulus "core-api terjangkau dari internet"
  else
    salah "core-api menjawab $kode lewat $url" "Lihat: docker logs siaga-core-api-1"
  fi
  # SSE tidak pernah selesai; curl dihentikan setelah 8 detik dan isinya dibaca.
  isi=$(curl -sN -m 8 ${WEB_ORIGIN:+-H "Origin: $WEB_ORIGIN"} "$url/v1/events" 2>/dev/null || true)
  if [[ "$isi" == *'"ready"'* ]]; then
    lulus "siaran langsung mengalir (SSE)"
  else
    salah "siaran langsung tidak mengalir" "Lihat: docker logs siaga-realtime-gateway-1"
  fi
  kode=$(curl -s -o /dev/null -m 8 -w '%{http_code}' --http1.1 -H 'Connection: Upgrade' -H 'Upgrade: websocket' \
    -H 'Sec-WebSocket-Version: 13' -H "Sec-WebSocket-Key: $(openssl rand -base64 16)" \
    ${WEB_ORIGIN:+-H "Origin: $WEB_ORIGIN"} "$url/v1/ws" 2>/dev/null || true)
  if [[ "$kode" == 101 ]]; then
    lulus "WebSocket tembus"
  else
    echo "  info   WebSocket dijawab $kode; web otomatis memakai SSE"
  fi
  for jalur in /healthz /status /metrics; do
    kode=$(http "$url$jalur")
    [[ "$kode" == 404 || "$kode" == 000 ]] || salah "$jalur menjawab $kode, seharusnya 404" "Pasang ulang Worker: make publik-setup"
  done
  if [[ -z "${WEB_ORIGIN:-}" ]]; then
    echo "  info   WEB_ORIGIN belum diisi; isi setelah web tayang di Vercel, lalu make publik"
  elif [[ "$(http "$WEB_ORIGIN/api/siaga/v1/hazards?limit=1")" == 200 ]]; then
    lulus "web di $WEB_ORIGIN mendapat data langsung"
  else
    salah "web di $WEB_ORIGIN tidak mendapat data" "Periksa CORE_API_URL di Vercel, lalu Redeploy (dibaca saat build)"
  fi
  if isi=$(compose exec -T cadangan siaga-pgbackrest ringkas 2>/dev/null); then
    while IFS= read -r baris; do lulus "$baris"; done <<<"$isi"
  else
    salah "${isi:-container cadangan tidak jalan}" "Lihat: docker logs siaga-cadangan-1 dan docs/setup/cadangan-postgres.md"
  fi
  return "$gagal"
}

case "${1:-}" in
setup | up | check | down) "$1" ;;
*)
  echo "Pakai: scripts/publik.sh setup|up|check|down" >&2
  exit 2
  ;;
esac
