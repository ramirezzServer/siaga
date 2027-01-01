#!/usr/bin/env bash
# Uji beban realtime-gateway (ADR 0038): k6 membuka CONNECTIONS koneksi
# WebSocket, lalu setelah semuanya tersambung kejadian uji diterbitkan ke
# stream HAZARD dan setiap klien harus menerima semuanya.
#
#   scripts/realtime-load.sh           cluster k3d (make realtime-load)
#   scripts/realtime-load.sh lokal     `make realtime` di laptop, tanpa kejadian uji
#
# Jalur cluster: k6 → Traefik di node k3d → gateway. Load balancer k3d (nginx
# di depan node) dilewati karena dibatasi 1.024 koneksi per worker dan tidak
# ada di produksi.
#
# Kejadian uji adalah hazard.quake.expired untuk ID "uji-beban-k6-<waktu>"
# yang tidak pernah ada, jadi peta dan database tidak berubah. Pesannya tinggal
# di stream HAZARD cluster lokal sampai retensinya habis (30 hari). Karena itu
# skrip ini menolak konteks kubectl selain k3d-siaga.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
TARGET=${1:-cluster}
CONNECTIONS=${CONNECTIONS:-5000}
RAMP=${RAMP:-20}
HOLD=${HOLD:-70}
EVENTS=${EVENTS:-30}
K6_IMAGE=${K6_IMAGE:?jalankan lewat make realtime-load}
STATUS_PORT=${STATUS_PORT:-28085} # port-forward sementara ke /status gateway

if [[ $TARGET == lokal ]]; then
  EVENTS=0
  net=(--add-host host.docker.internal:host-gateway -e WS_URL=ws://host.docker.internal:8085/v1/ws)
else
  ctx=$(kubectl config current-context 2>/dev/null || true)
  if [[ $ctx != k3d-siaga ]]; then
    echo "Konteks kubectl '$ctx', harus k3d-siaga." >&2
    exit 1
  fi
  net=(--network k3d-siaga -e WS_URL=ws://k3d-siaga-server-0/v1/ws -e HOST_HEADER=rt.siaga.localhost)
fi

connected() {
  curl -s --max-time 3 "http://127.0.0.1:$STATUS_PORT/status" |
    python3 -c 'import json, sys; print(json.load(sys.stdin)["status"]["clients"].get("ws", 0))' 2>/dev/null || echo 0
}

# Menunggu semua klien tersambung, lalu satu kejadian per detik. Kejadian ke-10
# sampai ke-20-an terbit selagi seperlima klien terputus.
publish() {
  local n=0
  for _ in $(seq 1 $((RAMP + 15))); do
    n=$(connected)
    ((n >= CONNECTIONS)) && break
    sleep 1
  done
  echo "tersambung: $n dari $CONNECTIONS; menerbitkan $EVENTS kejadian uji" >&2
  # HazardExpired{hazard_id}: tag 0x0a, panjang 32 (spasi), lalu 32 karakter.
  # Satu proses per kejadian, bukan --count --sleep: nats CLI 0.5 mengisi
  # {{.UnixNano}} sebelum jedanya, sehingga latensi terbaca 1 detik lebih lama.
  # shellcheck disable=SC2016 # $1 dan $2 milik sh di dalam nats-box
  kubectl -n siaga exec deploy/nats-box -- sh -ec \
    'i=0; while [ "$i" -lt "$1" ]; do nats --server nats://nats:4222 pub hazard.quake.expired "$2"; i=$((i + 1)); sleep 1; done' \
    _ "$EVENTS" $'\n uji-beban-k6-{{.UnixNano}}' </dev/null >/dev/null 2>&1 ||
    echo "GAGAL menerbitkan kejadian uji lewat nats-box" >&2
}

pids=()
trap '((${#pids[@]} == 0)) || kill "${pids[@]}" 2>/dev/null || true' EXIT
if ((EVENTS > 0)); then
  # Pod terbaru, bukan port-forward Tilt: Tilt tidak selalu mengikuti pod yang
  # diganti dari luar (kubectl rollout restart).
  pod=$(kubectl -n siaga get pods -l app.kubernetes.io/name=realtime-gateway --sort-by=.metadata.creationTimestamp \
    -o jsonpath='{.items[-1:].metadata.name}')
  [[ -n $pod ]] || { echo "Pod realtime-gateway tidak ada; jalankan make tilt." >&2; exit 1; }
  kubectl -n siaga port-forward "pod/$pod" "$STATUS_PORT:8085" >/dev/null 2>&1 &
  pids+=($!)
  publish &
  pids+=($!)
fi
code=0
docker run --rm -i --ulimit nofile=65536:65536 "${net[@]}" \
  -e CONNECTIONS="$CONNECTIONS" -e RAMP="$RAMP" -e HOLD="$HOLD" -e EVENTS="$EVENTS" \
  "$K6_IMAGE" run --quiet --no-usage-report - <tests/load/realtime.js || code=$?
exit "$code"
