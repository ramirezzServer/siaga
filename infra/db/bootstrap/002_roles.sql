-- Satu role per layanan, ditambah siaga_owner yang memiliki skema berisi data
-- pengguna dan hanya dipakai migrasi (ADR 0047). Dibuat NOLOGIN; login dan password diaktifkan terpisah
-- (Compose: 900_login_roles.sh, CloudNativePG: spec.managed.roles) supaya tidak ada password di SQL.
DO $$
DECLARE
  r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['siaga_geo', 'siaga_core', 'siaga_alert', 'siaga_ai', 'siaga_tiles',
                           'siaga_owner', 'siaga_akun', 'siaga_notify'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('CREATE ROLE %I NOLOGIN', r);
    END IF;
  END LOOP;
END
$$;

-- Tidak ada yang boleh membuat objek di schema public selain superuser.
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO siaga_geo, siaga_core, siaga_alert, siaga_ai, siaga_tiles,
  siaga_owner, siaga_akun, siaga_notify;
