#!/usr/bin/env bash
# Cadangan PostgreSQL dari sisi laptop (ADR 0045, docs/setup/cadangan-postgres.md).
# Pekerjaannya ada di deploy/images/postgres/siaga-pgbackrest di dalam image.
#
#   sekarang [penuh]  cadangkan sekarang
#   info              keadaan dan daftar cadangan
#   uji               pulihkan ke database sementara dan bandingkan isinya
#   pulih [WAKTU]     ganti database dengan isi cadangan
#   baru              mulai rantai cadangan baru setelah make reset
#
# Dipanggil lewat make (db-cadangan, db-pulih-uji, ...), yang mengekspor isi .env.
set -euo pipefail

IMAGE=siaga-postgres:local
VOLUME=${COMPOSE_PROJECT_NAME:-siaga}_pgdata
BATAS_PULIH=${BATAS_PULIH:-3600}
# UJI_MOUNT (volume:folder) dipakai CI, yang menyimpan cadangan di volume Docker.
compose() {
  docker compose -f deploy/compose/compose.lite.yaml --env-file .env --profile publik --profile tiles "$@"
}
[[ -f .env ]] || {
  echo "Jalankan dari root repo setelah make env (.env tidak ditemukan)." >&2
  exit 1
}
DB=${POSTGRES_DB:-siaga}
PEMILIK=${POSTGRES_USER:-postgres}

perlu_tujuan() {
  [[ -n "${ARCHIVE_BACKUP_URL:-}" ]] || {
    echo "ARCHIVE_BACKUP_URL kosong di .env. Jalankan sekali: make backup-setup" >&2
    exit 1
  }
}
perlu_jalan() {
  perlu_tujuan
  [[ -n "$(compose ps -q --status running cadangan)" ]] || {
    echo "Container cadangan belum jalan. Jalankan make up (atau make publik)." >&2
    exit 1
  }
}
# sql CONTAINER PERINTAH
sql() { docker exec "$1" psql -XAtq -v ON_ERROR_STOP=1 -U "$PEMILIK" -d "$DB" -c "$2"; }

# tunggu_pulih CONTAINER: sampai semua WAL diputar dan database menerima tulisan.
tunggu_pulih() {
  local mulai=$SECONDS
  until [[ "$(sql "$1" 'select pg_is_in_recovery()' 2>/dev/null || true)" == f ]]; do
    if [[ "$(docker inspect -f '{{.State.Running}}' "$1" 2>/dev/null)" != true ]]; then
      docker logs --tail 30 "$1" >&2
      echo "Database hasil pemulihan berhenti sendiri; log di atas." >&2
      return 1
    fi
    if ((SECONDS - mulai > BATAS_PULIH)); then
      echo "Pemulihan belum selesai setelah $BATAS_PULIH detik. Lihat: docker logs $1" >&2
      return 1
    fi
    sleep 2
  done
}

# Jumlah baris setiap tabel layanan, satu per baris: skema.tabel|jumlah
HITUNG="select format('%I.%I', schemaname, tablename) || '|' ||
  (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from %I.%I', schemaname, tablename), false, true, '')))[1]
  from pg_tables where schemaname in ('ref', 'hazard', 'ts', 'core', 'alert', 'ai') order by 1"

uji() {
  local asal nama volume mulai t_salin t_total segmen sebelum pulih sesudah gagal=0 batas
  perlu_jalan
  compose exec -T cadangan siaga-pgbackrest ringkas || {
    echo "Belum bisa diuji. Cadangan pertama dibuat sendiri beberapa menit setelah make up;" >&2
    echo "pantau dengan: docker logs -f siaga-cadangan-1" >&2
    exit 1
  }
  asal=$(compose ps -q postgres)
  nama=siaga-uji-pulih-$$
  volume=$nama
  # shellcheck disable=SC2064
  trap "docker rm -f '$nama' >/dev/null 2>&1 || true; docker volume rm '$volume' >/dev/null 2>&1 || true" EXIT

  echo "== 1/4 kirim WAL terakhir ($(sql "$asal" "select pg_size_pretty(pg_database_size('$DB'))") di database yang berjalan)"
  sebelum=$(sql "$asal" "$HITUNG")
  # Penanda supaya segmen yang berjalan pasti berisi dan bisa ditutup.
  sql "$asal" "select pg_logical_emit_message(true, 'siaga', 'uji pulih')" >/dev/null
  segmen=$(sql "$asal" 'select pg_walfile_name(pg_switch_wal())')
  batas=$((SECONDS + 180))
  until [[ -n "$(docker exec "$asal" find /var/lib/postgresql/data/pg_wal/archive_status -name "$segmen.done")" ]] ||
    [[ "$(sql "$asal" "select coalesce(last_archived_wal >= '$segmen', false) from pg_stat_archiver")" == t ]]; do
    if ((SECONDS > batas)); then
      echo "WAL $segmen belum terkirim setelah 3 menit. Lihat: docker logs siaga-postgres-1" >&2
      exit 1
    fi
    sleep 2
  done

  echo "== 2/4 unduh cadangan ke volume sementara"
  mulai=$SECONDS
  docker volume create "$volume" >/dev/null
  # -e NAMA tanpa nilai: diteruskan dari environment, tidak terlihat di ps.
  docker run --rm ${UJI_MOUNT:+-v "$UJI_MOUNT"} -v "$volume:/var/lib/postgresql/data" -e POSTGRES_USER -e POSTGRES_DB \
    -e ARCHIVE_BACKUP_URL -e ARCHIVE_BACKUP_S3_ACCESS_KEY_ID -e ARCHIVE_BACKUP_S3_SECRET_ACCESS_KEY \
    "$IMAGE" siaga-pgbackrest pulih
  t_salin=$((SECONDS - mulai))

  echo "== 3/4 putar WAL dan nyalakan"
  # archive_mode=off: salinan uji tidak boleh menulis ke cadangan yang asli.
  docker run -d --name "$nama" ${UJI_MOUNT:+-v "$UJI_MOUNT"} --shm-size 256m -v "$volume:/var/lib/postgresql/data" \
    -e POSTGRES_USER -e POSTGRES_DB \
    -e ARCHIVE_BACKUP_URL -e ARCHIVE_BACKUP_S3_ACCESS_KEY_ID -e ARCHIVE_BACKUP_S3_SECRET_ACCESS_KEY \
    "$IMAGE" postgres -c archive_mode=off >/dev/null
  tunggu_pulih "$nama"
  t_total=$((SECONDS - mulai))

  echo "== 4/4 bandingkan"
  pulih=$(sql "$nama" "$HITUNG")
  sesudah=$(sql "$asal" "$HITUNG")
  # Data terus masuk selama uji, jadi jumlah hasil pulih harus berada di antara
  # jumlah sebelum WAL dikirim dan jumlah sekarang.
  if ! SEBELUM=$sebelum PULIH=$pulih SESUDAH=$sesudah python3 - <<'PY'; then gagal=1; fi
import os, sys
def baca(nama):
    return {k: int(v) for k, v in (b.split("|") for b in os.environ[nama].splitlines() if b)}
a, p, z = baca("SEBELUM"), baca("PULIH"), baca("SESUDAH")
salah = 0
for t in sorted(a):
    bawah, atas = sorted((a[t], z.get(t, a[t])))
    ok = t in p and bawah <= p[t] <= atas
    salah += not ok
    if not ok or p[t]:
        print(f"  {'ok   ' if ok else 'GAGAL'}  {t:<32} {p.get(t, 'tidak ada'):>10}" + ("" if ok else f"  (seharusnya {bawah}..{atas})"))
if not a or not any(a.values()):
    print("  GAGAL  database yang berjalan kosong, tidak ada yang dibandingkan")
    salah += 1
sys.exit(1 if salah else 0)
PY
  if docker exec "$nama" pg_amcheck -U "$PEMILIK" -d "$DB" --install-missing --no-strict-names; then
    echo "  ok     struktur tabel dan indeks (pg_amcheck)"
  else
    echo "  GAGAL  pg_amcheck menemukan kerusakan"
    gagal=1
  fi
  if ((gagal)); then
    echo "UJI PULIH GAGAL." >&2
    return 1
  fi
  echo
  echo "Uji pulih lulus $(date '+%Y-%m-%d %H:%M %Z'): unduh ${t_salin} detik, siap dipakai dalam ${t_total} detik."
}

pulih() {
  local waktu=${1:-} jawab salinan="" p
  perlu_tujuan
  for p in 8081:ingest 8082:geo 8083:core; do
    if curl -s -o /dev/null -m 2 "http://127.0.0.1:${p%%:*}/healthz" &&
      [[ -z "$(docker ps -q --filter "publish=${p%%:*}")" ]]; then
      echo "make ${p#*:} masih jalan. Hentikan dulu (Ctrl+C di terminalnya)." >&2
      exit 1
    fi
  done
  echo "Database $DB akan diganti dengan isi cadangan${waktu:+ per $waktu}."
  echo "Yang sekarang disalin dulu ke volume lain, jadi masih bisa dikembalikan."
  read -rp "Ketik 'pulihkan' untuk lanjut: " jawab
  [[ "$jawab" == pulihkan ]] || {
    echo "Dibatalkan."
    exit 1
  }

  echo "== 1/4 siapkan image dan hentikan layanan yang memakai database"
  compose build postgres
  compose stop martin geo-processor core-api migrasi cadangan postgres

  echo "== 2/4 salin database yang sekarang"
  if docker volume inspect "$VOLUME" >/dev/null 2>&1; then
    salinan=$VOLUME-sebelum-$(date +%Y%m%d-%H%M%S)
    docker run --rm -u 0 -v "$VOLUME:/dari:ro" -v "$salinan:/ke" "$IMAGE" cp -a /dari/. /ke/
    echo "Tersimpan di volume $salinan"
    compose run --rm --no-deps -T postgres bash -c 'find "$PGDATA" -mindepth 1 -delete'
  fi

  echo "== 3/4 unduh cadangan, putar WAL"
  if ! compose run --rm --no-deps -T postgres siaga-pgbackrest pulih "$waktu"; then
    echo "Pemulihan gagal; database sekarang kosong.${salinan:+ Kembalikan yang lama dengan:}" >&2
    [[ -z "$salinan" ]] ||
      echo "  docker run --rm -u 0 -v $salinan:/dari:ro -v $VOLUME:/ke $IMAGE bash -c 'find /ke -mindepth 1 -delete; cp -a /dari/. /ke/'" >&2
    exit 1
  fi
  compose up -d postgres
  p=$(compose ps -q postgres)
  tunggu_pulih "$p"
  # Password di cadangan berasal dari .env saat itu; samakan dengan .env sekarang.
  docker exec "$p" bash /docker-entrypoint-initdb.d/900_login_roles.sh
  docker exec "$p" bash -c 'psql -Xq -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v u="$POSTGRES_USER" -v p="$POSTGRES_PASSWORD" <<<"ALTER ROLE :\"u\" PASSWORD :'"'p'"';"'

  echo "== 4/4 cadangkan hasil pemulihan"
  compose up -d cadangan
  compose exec -T cadangan siaga-pgbackrest sekarang penuh ||
    echo "Cadangan belum berhasil; container cadangan mencoba lagi sendiri tiap 15 menit." >&2
  echo
  echo "Selesai. Nyalakan layanan lagi: make publik"
  [[ -z "$salinan" ]] || echo "Setelah yakin isinya benar, buang salinan lama: docker volume rm $salinan"
}

baru() {
  local jawab
  perlu_jalan
  echo "Database yang sekarang menggantikan yang selama ini dicadangkan. make db-pulih tidak lagi"
  echo "memilih cadangan database lama, dan cadangan itu dihapus dalam ±7 hari."
  read -rp "Ketik 'ganti' untuk lanjut: " jawab
  [[ "$jawab" == ganti ]] || {
    echo "Dibatalkan."
    exit 1
  }
  compose exec -T cadangan siaga-pgbackrest rantai-baru
}

case "${1:-}" in
sekarang)
  perlu_jalan
  compose exec -T cadangan siaga-pgbackrest sekarang "${2:-}"
  compose exec -T cadangan siaga-pgbackrest ringkas
  ;;
info)
  perlu_jalan
  compose exec -T cadangan siaga-pgbackrest ringkas || true
  compose exec -T cadangan siaga-pgbackrest info
  ;;
uji) uji ;;
pulih) pulih "${2:-}" ;;
baru) baru ;;
*)
  echo "Pakai: scripts/db-cadangan.sh sekarang|info|uji|pulih|baru" >&2
  exit 2
  ;;
esac
