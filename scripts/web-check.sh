#!/usr/bin/env bash
# Memeriksa apakah web akan mendapat data langsung: core-api, realtime-gateway, dan izin
# asal halamannya. Hanya membaca; tidak mengubah apa pun. Dipanggil `make web-check`.
set -uo pipefail
ASAL="${WEB_ORIGIN:-http://localhost:3100}"
CORE="${CORE_API_URL:-http://127.0.0.1:8083}"
SIARAN="${REALTIME_URL:-http://127.0.0.1:8085}"
gagal=0

kode() { curl -s -o /dev/null -m 5 -w '%{http_code}' "$@" 2>/dev/null || true; }
lulus() { echo "  ok     $1"; }
salah() {
  echo "  GAGAL  $1"
  echo "         $2"
  gagal=1
}

if [ "$(kode "$CORE/v1/hazards?limit=1")" = 200 ]; then
  lulus "core-api menjawab di $CORE"
else
  salah "core-api tidak menjawab di $CORE" "Web menampilkan data contoh. Jalankan: make core"
fi

# Tanpa header Upgrade, gateway yang mengizinkan asal ini menjawab 426 atau 400, bukan 403.
case "$(kode -H "Origin: $ASAL" "$SIARAN/v1/ws")" in
000) salah "realtime-gateway tidak menjawab di $SIARAN" "Data tetap diperbarui tiap menit. Jalankan: make realtime" ;;
403) salah "realtime-gateway menolak halaman dari $ASAL" \
  "Prosesnya dari sebelum patch, atau REALTIME_ORIGINS di .env masih lama. Hentikan: pkill -f realtime-gateway, lalu make realtime" ;;
*) lulus "realtime-gateway mengizinkan $ASAL" ;;
esac

if [ "$(kode "$ASAL/peta")" = 200 ]; then
  lulus "web menjawab di $ASAL"
else
  echo "  info   web belum jalan di $ASAL (make web)"
fi
exit "$gagal"
