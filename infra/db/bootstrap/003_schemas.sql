-- Schema per batas layanan (lihat dokumen arsitektur, bagian Lapisan data).
-- Pemilik schema adalah satu-satunya yang boleh membuat tabel di dalamnya; akses lintas
-- layanan diberikan eksplisit oleh migrasi pemilik schema, tidak pernah lewat superuser.
CREATE SCHEMA IF NOT EXISTS ref    AUTHORIZATION siaga_geo;
CREATE SCHEMA IF NOT EXISTS hazard AUTHORIZATION siaga_geo;
CREATE SCHEMA IF NOT EXISTS ts     AUTHORIZATION siaga_geo;
CREATE SCHEMA IF NOT EXISTS ai     AUTHORIZATION siaga_ai;

-- Data pengguna (ADR 0047): pemiliknya siaga_owner, yang hanya dipakai migrasi.
-- Layanan mendapat hak per tabel, jadi tidak ada proses yang jalan sehari-hari
-- yang bisa mematikan Row Level Security atau mengubah audit log.
CREATE SCHEMA IF NOT EXISTS core   AUTHORIZATION siaga_owner;
CREATE SCHEMA IF NOT EXISTS alert  AUTHORIZATION siaga_owner;
CREATE SCHEMA IF NOT EXISTS notify AUTHORIZATION siaga_owner;
CREATE SCHEMA IF NOT EXISTS audit  AUTHORIZATION siaga_owner;
-- Database dari sebelum ADR 0047: core dan alert (masih kosong) milik layanannya.
ALTER SCHEMA core  OWNER TO siaga_owner;
ALTER SCHEMA alert OWNER TO siaga_owner;

-- Tabel riwayat goose per layanan disimpan di schema miliknya sendiri, jadi setiap
-- layanan bisa bermigrasi mandiri tanpa hak atas schema lain.
