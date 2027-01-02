-- Test hak akses data pengguna (ADR 0047). Dijalankan sebagai superuser; setiap
-- bagian memakai role layanan yang sebenarnya lewat SET ROLE. Semuanya di dalam
-- satu transaksi yang dibatalkan, jadi aman di database berisi data.
\set QUIET on
BEGIN;
-- Skema sementara: role layanan tidak bisa memakai pg_temp milik superuser.
CREATE SCHEMA uji;
GRANT USAGE ON SCHEMA uji TO PUBLIC;

CREATE FUNCTION uji.must_fail(stmt text, state text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE stmt;
  RAISE EXCEPTION 'seharusnya ditolak: %', stmt USING ERRCODE = 'XXUJI';
EXCEPTION
  WHEN SQLSTATE 'XXUJI' THEN RAISE;
  WHEN OTHERS THEN
    IF SQLSTATE <> state THEN
      RAISE EXCEPTION '% (%), seharusnya %: %', SQLERRM, SQLSTATE, state, stmt;
    END IF;
END $$;
CREATE FUNCTION uji.must_equal(got bigint, want bigint, what text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF got IS DISTINCT FROM want THEN RAISE EXCEPTION '%: dapat %, seharusnya %', what, got, want; END IF;
END $$;
-- Jumlah baris yang tersentuh perintah tulis.
CREATE FUNCTION uji.touched(stmt text) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN EXECUTE stmt; GET DIAGNOSTICS n = ROW_COUNT; RETURN n; END $$;

CREATE FUNCTION uji.place(slot int, name text, lon float8, lat float8, region text) RETURNS text LANGUAGE sql AS
  $$ SELECT format('INSERT INTO core.saved_place (account_id, slot, name, geom, region_code) VALUES (core.current_account(), %s, %L, ST_SetSRID(ST_MakePoint(%L::float8, %L::float8), 4326), %L)', slot, name, lon, lat, region) $$;
CREATE FUNCTION uji.notify(account uuid, level int) RETURNS text LANGUAGE sql AS
  $$ SELECT format('INSERT INTO alert.notification (account_id, event_id, event_kind, event_revision, level, drill, place_name, distance_km, push, reason, occurred_at, deliver_until)
       VALUES (%L, ''cccccccc-cccc-4ccc-8ccc-cccccccccccc'', ''quake'', 1, %s, false, ''Rumah'', 14, true, ''new'', now(), now() + interval ''30 min'')', account, level) $$;

\set A '''aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'''
\set B '''bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'''

-- Dua akun, masing-masing menulis datanya sendiri lewat role siaga_akun.
SET ROLE siaga_akun;
SELECT set_config('siaga.account_id', :A, true) \g /dev/null
INSERT INTO core.account (id) VALUES (:A);
INSERT INTO core.saved_place (account_id, slot, name, geom, region_code)
  VALUES (:A, 1, 'Rumah', ST_SetSRID(ST_MakePoint(107.61, -6.90), 4326), '32.73.01.1001');
INSERT INTO core.alert_setting (account_id, min_quake) VALUES (:A, 3);
SELECT set_config('siaga.account_id', :B, true) \g /dev/null
INSERT INTO core.account (id) VALUES (:B);
INSERT INTO core.saved_place (account_id, slot, name, geom, region_code)
  VALUES (:B, 1, 'Rumah', ST_SetSRID(ST_MakePoint(107.70, -6.95), 4326), '32.73.01.1002');

-- B tidak melihat, mengubah, menghapus, atau menulis atas nama A.
SELECT uji.must_equal((SELECT count(*) FROM core.account), 1, 'akun terlihat') \g /dev/null
SELECT uji.must_equal((SELECT count(*) FROM core.saved_place), 1, 'lokasi terlihat') \g /dev/null
SELECT uji.must_equal((SELECT count(*) FROM core.alert_setting), 0, 'ambang A terlihat B') \g /dev/null
SELECT uji.must_equal(uji.touched('UPDATE core.saved_place SET name = ''x'' WHERE account_id = ' || quote_literal(:A)), 0, 'ubah lokasi A') \g /dev/null
SELECT uji.must_equal(uji.touched('DELETE FROM core.account WHERE id = ' || quote_literal(:A)), 0, 'hapus akun A') \g /dev/null
SELECT uji.must_fail('INSERT INTO core.saved_place (account_id, slot, name, geom, region_code) VALUES (' || quote_literal(:A) ||
  ', 2, ''Titipan'', ST_SetSRID(ST_MakePoint(107.61, -6.90), 4326), ''32.73.01.1001'')', '42501') \g /dev/null
-- Baris sendiri tidak bisa dipindahkan ke akun lain, walaupun RLS lalai.
SELECT uji.must_fail('UPDATE core.saved_place SET account_id = ' || quote_literal(:A), '42501') \g /dev/null
SELECT uji.must_fail('UPDATE core.saved_place SET created_at = now()', '42501') \g /dev/null
SELECT uji.must_fail('TRUNCATE core.saved_place', '42501') \g /dev/null
SELECT uji.must_fail('ALTER TABLE core.saved_place DISABLE ROW LEVEL SECURITY', '42501') \g /dev/null
SELECT uji.must_fail('SELECT * FROM core.alert_target', '42501') \g /dev/null

-- Tanpa akun di transaksi: kosong, bukan semuanya.
SELECT set_config('siaga.account_id', '', true) \g /dev/null
SELECT uji.must_equal((SELECT count(*) FROM core.saved_place), 0, 'lokasi tanpa akun') \g /dev/null
SELECT uji.must_fail('INSERT INTO core.account (id) VALUES (gen_random_uuid())', '42501') \g /dev/null

-- Batas isi lokasi.
SELECT set_config('siaga.account_id', :B, true) \g /dev/null
SELECT uji.must_fail(uji.place(6, 'Keenam', 107.6, -6.9, '32.73.01.1001'), '23514') \g /dev/null
SELECT uji.must_fail(uji.place(1, 'Slot sama', 107.6, -6.9, '32.73.01.1001'), '23505') \g /dev/null
SELECT uji.must_fail(uji.place(2, 'RUMAH', 107.6, -6.9, '32.73.01.1001'), '23505') \g /dev/null
SELECT uji.must_fail(uji.place(2, 'Surabaya', 112.7, -7.2, '35.78.01.1001'), '23514') \g /dev/null
SELECT uji.must_fail(uji.place(2, 'Bujur NaN', 'NaN', -6.9, '32.73.01.1001'), '23514') \g /dev/null
SELECT uji.must_fail(uji.place(2, '', 107.6, -6.9, '32.73.01.1001'), '23514') \g /dev/null
SELECT uji.must_fail(uji.place(2, 'Rumah' || chr(10) || 'BMKG: evakuasi', 107.6, -6.9, '32.73.01.1001'), '23514') \g /dev/null
SELECT uji.must_fail(uji.place(2, 'Rumah' || chr(8238), 107.6, -6.9, '32.73.01.1001'), '23514') \g /dev/null
SELECT uji.must_fail('INSERT INTO core.alert_setting (account_id, min_quake) VALUES (core.current_account(), 5)', '23514') \g /dev/null
SELECT uji.must_fail('INSERT INTO core.alert_setting (account_id, quiet_from) VALUES (core.current_account(), ''22:00'')', '23514') \g /dev/null

-- Audit log: siaga_akun hanya menambah; pemiliknya pun tidak bisa menghapus.
INSERT INTO audit.action_log (actor, action, target) VALUES (:B, 'place.create', 'uji');
SELECT uji.must_fail('SELECT * FROM audit.action_log', '42501') \g /dev/null
SELECT uji.must_fail('INSERT INTO audit.action_log (action, at) VALUES (''place.create'', ''2020-01-01'')', '42501') \g /dev/null
RESET ROLE;
SET ROLE siaga_owner;
SELECT uji.must_fail('DELETE FROM audit.action_log', '42501') \g /dev/null
SELECT uji.must_fail('UPDATE audit.action_log SET actor = NULL', '42501') \g /dev/null
SELECT uji.must_fail('TRUNCATE audit.action_log', '42501') \g /dev/null
RESET ROLE;

-- alert-engine: view, bukan tabel. Notifikasi sekali per tingkat.
SET ROLE siaga_alert;
SELECT uji.must_equal((SELECT count(*) FROM core.alert_target WHERE account_id IN (:A, :B)), 2, 'target peringatan') \g /dev/null
SELECT uji.must_equal((SELECT min_quake FROM core.alert_target WHERE account_id = :A), 3, 'ambang A') \g /dev/null
SELECT uji.must_equal((SELECT min_quake FROM core.alert_target WHERE account_id = :B), 2, 'ambang bawaan B') \g /dev/null
SELECT uji.must_fail('SELECT * FROM core.saved_place', '42501') \g /dev/null
SELECT uji.must_fail('UPDATE core.alert_target SET place_name = ''x''', '55000') \g /dev/null
SELECT uji.must_equal(uji.touched(uji.notify(:A, 3)), 1, 'notifikasi A') \g /dev/null
SELECT uji.must_fail(uji.notify(:A, 3), '23505') \g /dev/null
SELECT uji.must_equal(uji.touched(uji.notify(:A, 4)), 1, 'eskalasi A') \g /dev/null
SELECT uji.must_fail(uji.notify(:A, 1), '23514') \g /dev/null
SELECT uji.must_fail('DELETE FROM alert.notification', '42501') \g /dev/null
INSERT INTO alert.outbox (notification_id) SELECT id FROM alert.notification WHERE account_id = :A AND level = 3;
RESET ROLE;

-- notifier membaca notifikasi, tidak lokasi.
SET ROLE siaga_notify;
SELECT uji.must_equal((SELECT count(*) FROM alert.notification WHERE account_id = :A), 2, 'notifikasi untuk notifier') \g /dev/null
SELECT uji.must_fail('SELECT * FROM core.alert_target', '42501') \g /dev/null
RESET ROLE;

-- Kotak masuk: hanya milik sendiri, hanya read_at yang bisa diubah.
SET ROLE siaga_akun;
SELECT uji.must_equal((SELECT count(*) FROM alert.notification), 0, 'kotak masuk B') \g /dev/null
SELECT set_config('siaga.account_id', :A, true) \g /dev/null
SELECT uji.must_equal(uji.touched('UPDATE alert.notification SET read_at = now()'), 2, 'tandai dibaca') \g /dev/null
SELECT uji.must_fail('UPDATE alert.notification SET level = 2', '42501') \g /dev/null
-- Lokasi dihapus: kotak masuk tetap ada. Akun dihapus: semuanya hilang.
DELETE FROM core.saved_place;
SELECT uji.must_equal((SELECT count(*) FROM alert.notification), 2, 'kotak masuk setelah lokasi dihapus') \g /dev/null
DELETE FROM core.account;
RESET ROLE;
SELECT uji.must_equal((SELECT count(*) FROM core.saved_place WHERE account_id = :A) + (SELECT count(*) FROM core.alert_setting WHERE account_id = :A)
  + (SELECT count(*) FROM alert.notification WHERE account_id = :A), 0, 'sisa data setelah akun dihapus') \g /dev/null

-- API publik dan role lain sama sekali tidak menjangkau data pengguna.
DO $$
DECLARE r text; t text;
BEGIN
  FOREACH r IN ARRAY ARRAY['siaga_core', 'siaga_geo', 'siaga_ai', 'siaga_tiles'] LOOP
    FOREACH t IN ARRAY ARRAY['core', 'alert', 'notify', 'audit'] LOOP
      IF has_schema_privilege(r, t, 'USAGE') OR has_schema_privilege(r, t, 'CREATE') THEN
        RAISE EXCEPTION '% punya hak di skema %', r, t;
      END IF;
    END LOOP;
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname ~ '^siaga_' AND (rolsuper OR rolbypassrls OR rolcreaterole)) THEN
    RAISE EXCEPTION 'ada role siaga yang bisa melewati RLS';
  END IF;
END $$;

ROLLBACK;
\echo 'hak akses data pengguna: lulus'
