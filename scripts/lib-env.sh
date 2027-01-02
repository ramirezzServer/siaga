# Dipakai skrip yang mengisi .env; di-source dari root repo, tidak dijalankan langsung.
# shellcheck shell=bash

# isi_env NAMA NILAI mengganti atau menambah satu baris .env tanpa mencetak nilainya.
# Ditulis ke berkas sementara lalu ditukar: .env memegang satu-satunya salinan
# beberapa rahasia, jadi listrik mati di tengah jalan tidak boleh mengosongkannya.
isi_env() {
  NAMA=$1 NILAI=$2 python3 - <<'PY'
import os, re, tempfile
nama, nilai = os.environ["NAMA"], os.environ["NILAI"]
with open(".env") as f:
    teks = f.read()
baris = f"{nama}={nilai}"
pola = re.compile(rf"^{re.escape(nama)}=.*$", re.M)
teks = pola.sub(lambda _: baris, teks) if pola.search(teks) else teks.rstrip("\n") + f"\n{baris}\n"
# mkstemp membuat berkas dengan izin 600. realpath: .env boleh berupa symlink.
tujuan = os.path.realpath(".env")
fd, sementara = tempfile.mkstemp(prefix=".env.", dir=os.path.dirname(tujuan))
try:
    with os.fdopen(fd, "w") as f:
        f.write(teks)
        f.flush()
        os.fsync(f.fileno())
    os.replace(sementara, tujuan)
except BaseException:
    os.unlink(sementara)
    raise
PY
}
