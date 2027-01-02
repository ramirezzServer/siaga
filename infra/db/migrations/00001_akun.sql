-- +goose Up
-- Skema data pengguna (fase 3a-2, ADR 0047). Dijalankan sebagai siaga_owner;
-- layanan memakai role lain yang hanya mendapat hak di bawah:
--
--   siaga_akun    modul akun core-api, dibatasi Row Level Security
--   siaga_alert   alert-engine: membaca lokasi lewat view, menulis notifikasi
--   siaga_notify  notifier: membaca notifikasi, menulis hasil kirim
--
-- siaga_core (API baca publik) tidak mendapat hak apa pun di sini.

-- Akun yang sedang dilayani. core-api mengisinya per transaksi dengan
-- SET LOCAL dari `sub` token yang sudah diperiksa. Kosong berarti tidak ada
-- baris yang terlihat, bukan semua baris.
-- +goose StatementBegin
CREATE FUNCTION core.current_account() RETURNS uuid
  LANGUAGE sql STABLE PARALLEL SAFE
  SET search_path = pg_catalog
  AS $$ SELECT nullif(current_setting('siaga.account_id', true), '')::uuid $$;
-- +goose StatementEnd
REVOKE EXECUTE ON FUNCTION core.current_account() FROM PUBLIC;
COMMENT ON FUNCTION core.current_account() IS 'Akun transaksi ini (SET LOCAL siaga.account_id); NULL = tidak ada';

-- Nama yang ditulis pengguna tampil di layar kunci dan Telegram: tanpa karakter
-- kontrol, pembalik arah tulisan, atau spasi tak terlihat.
CREATE DOMAIN core.label AS text
  CONSTRAINT label_trimmed CHECK (VALUE = btrim(VALUE) AND length(VALUE) BETWEEN 1 AND 40)
  CONSTRAINT label_printable CHECK (VALUE !~ '[\u0001-\u001F\u007F-\u009F\u200B-\u200F\u2028-\u202E\u2060-\u2069\uFEFF]');

-- id = `sub` dari Keycloak. Nama dan email tinggal di Keycloak saja, jadi
-- database ini tidak bisa menjawab lokasi siapa yang tersimpan di sini.
CREATE TABLE core.account (
  id         uuid PRIMARY KEY CONSTRAINT account_id_not_nil CHECK (id <> '00000000-0000-0000-0000-000000000000'),
  locale     text NOT NULL DEFAULT 'id' CONSTRAINT account_locale_known CHECK (locale IN ('id', 'en')),
  -- Ikut menerima kejadian latihan (US-16).
  drill      boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE core.account IS 'Akun warga; identitasnya (nama, email) hanya ada di Keycloak';

-- Lokasi tersimpan. slot 1..5 yang unik per akun menjaga batas 5 lokasi juga
-- saat dua permintaan datang bersamaan, tanpa kunci atau trigger.
CREATE TABLE core.saved_place (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id  uuid NOT NULL REFERENCES core.account (id) ON DELETE CASCADE,
  slot        smallint NOT NULL CONSTRAINT saved_place_slot_range CHECK (slot BETWEEN 1 AND 5),
  name        core.label NOT NULL,
  -- Kotak Jawa Barat; batas tepatnya diperiksa core-api lewat ref.region.
  geom        geometry(Point, 4326) NOT NULL
              CONSTRAINT saved_place_in_jabar CHECK (ST_X(geom) BETWEEN 106.3 AND 108.9 AND ST_Y(geom) BETWEEN -7.9 AND -5.7),
  region_code text NOT NULL CONSTRAINT saved_place_region_jabar CHECK (region_code ~ '^32\.[0-9]{2}\.[0-9]{2}\.[0-9]{4}$'),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT saved_place_slot_unique UNIQUE (account_id, slot)
);
CREATE UNIQUE INDEX saved_place_name_unique ON core.saved_place (account_id, lower(name));
CREATE INDEX saved_place_geom_gix ON core.saved_place USING gist (geom);
CREATE INDEX saved_place_region_idx ON core.saved_place (region_code);
COMMENT ON TABLE core.saved_place IS 'Lokasi tersimpan, paling banyak 5 per akun; tidak pernah terlihat pengguna lain';

-- Ambang pribadi dan jam tenang (US-14). Angkanya 2 Waspada, 3 Siaga, 4 Bahaya.
-- Tidak ada nilai untuk mematikan: Bahaya selalu dikirim.
CREATE TABLE core.alert_setting (
  account_id  uuid PRIMARY KEY REFERENCES core.account (id) ON DELETE CASCADE,
  min_quake   smallint NOT NULL DEFAULT 2 CONSTRAINT alert_setting_quake_range CHECK (min_quake BETWEEN 2 AND 4),
  min_weather smallint NOT NULL DEFAULT 2 CONSTRAINT alert_setting_weather_range CHECK (min_weather BETWEEN 2 AND 4),
  min_flood   smallint NOT NULL DEFAULT 2 CONSTRAINT alert_setting_flood_range CHECK (min_flood BETWEEN 2 AND 4),
  min_fire    smallint NOT NULL DEFAULT 2 CONSTRAINT alert_setting_fire_range CHECK (min_fire BETWEEN 2 AND 4),
  -- Jam WIB. Boleh melewati tengah malam (22.00–06.00).
  quiet_from  time,
  quiet_to    time,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT alert_setting_quiet_pair CHECK (
    (quiet_from IS NULL) = (quiet_to IS NULL) AND (quiet_from IS NULL OR quiet_from <> quiet_to)
  )
);
COMMENT ON TABLE core.alert_setting IS 'Ambang per bahaya dan jam tenang; tanpa baris berarti bawaan';

-- Satu-satunya jalan alert-engine ke lokasi orang. View milik siaga_owner, jadi
-- tidak terkena RLS, dan siaga_alert tidak punya hak ke tabel di belakangnya.
CREATE VIEW core.alert_target WITH (security_barrier) AS
  SELECT p.id AS place_id, p.account_id, p.name AS place_name, p.slot, p.geom, p.region_code,
         a.locale, a.drill,
         coalesce(s.min_quake, 2::smallint)   AS min_quake,
         coalesce(s.min_weather, 2::smallint) AS min_weather,
         coalesce(s.min_flood, 2::smallint)   AS min_flood,
         coalesce(s.min_fire, 2::smallint)    AS min_fire
  FROM core.saved_place p
  JOIN core.account a ON a.id = p.account_id
  LEFT JOIN core.alert_setting s ON s.account_id = p.account_id;
COMMENT ON VIEW core.alert_target IS 'Lokasi dan ambang untuk pencocokan peringatan (ADR 0047)';

-- Peringatan per pengguna, sekaligus isi kotak masuk. Kunci unik dengan tingkat:
-- kejadian yang naik tingkat boleh mengirim lagi, pesan ulang tidak.
CREATE TABLE alert.notification (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id     uuid NOT NULL REFERENCES core.account (id) ON DELETE CASCADE,
  event_id       uuid NOT NULL,
  event_kind     text NOT NULL CONSTRAINT notification_kind_known CHECK (event_kind IN ('quake', 'weather', 'flood', 'fire')),
  event_revision integer NOT NULL CONSTRAINT notification_revision_positive CHECK (event_revision >= 1),
  level          smallint NOT NULL CONSTRAINT notification_level_range CHECK (level BETWEEN 2 AND 4),
  drill          boolean NOT NULL,
  -- Lokasi yang dipakai; salinan nama supaya kotak masuk tetap terbaca setelah
  -- lokasinya dihapus. Ikut terhapus bersama akun.
  place_id       uuid REFERENCES core.saved_place (id) ON DELETE SET NULL,
  place_name     core.label NOT NULL,
  distance_km    double precision NOT NULL CONSTRAINT notification_distance_range CHECK (distance_km BETWEEN 0 AND 2000),
  -- false = hanya kotak masuk: kejadiannya sudah basi saat diproses, atau
  -- susulan yang digabung ke peringatan sebelumnya.
  push           boolean NOT NULL,
  reason         text NOT NULL CONSTRAINT notification_reason_known CHECK (reason IN ('new', 'escalated', 'stale', 'aftershock')),
  occurred_at    timestamptz NOT NULL,
  -- Lewat waktu ini pesan tidak boleh lagi dikirim ke kanal mana pun.
  deliver_until  timestamptz NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  read_at        timestamptz,
  CONSTRAINT notification_once_per_level UNIQUE (account_id, event_id, level),
  CONSTRAINT notification_push_reason CHECK (push = (reason IN ('new', 'escalated')))
);
CREATE INDEX notification_inbox_idx ON alert.notification (account_id, created_at DESC);
CREATE INDEX notification_event_idx ON alert.notification (event_id);
-- Mencari gempa lain yang berdekatan waktunya (penggabungan susulan).
CREATE INDEX notification_quake_idx ON alert.notification (occurred_at) WHERE event_kind = 'quake' AND push;
CREATE INDEX notification_place_idx ON alert.notification (place_id);
COMMENT ON TABLE alert.notification IS 'Peringatan per pengguna (alert-engine); juga kotak masuk di web';

-- Pesan notify.* menunggu diterbitkan, satu transaksi dengan notifikasinya.
-- Hanya ID: isi pesan dibaca notifier saat mengirim, jadi penghapusan akun
-- langsung membatalkan kiriman yang masih mengantre.
CREATE TABLE alert.outbox (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  notification_id uuid NOT NULL CONSTRAINT alert_outbox_once UNIQUE REFERENCES alert.notification (id) ON DELETE CASCADE,
  traceparent     text CONSTRAINT alert_outbox_traceparent_format CHECK (traceparent ~ '^00-[0-9a-f]{32}-[0-9a-f]{16}-0[0-3]$'),
  created_at      timestamptz NOT NULL DEFAULT now()
);

-- Jejak tindakan, hanya bisa ditambah. actor adalah UUID akun: setelah akun
-- dihapus dari Keycloak, tidak bisa lagi dikaitkan ke orang.
CREATE TABLE audit.action_log (
  id      bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at      timestamptz NOT NULL DEFAULT now(),
  actor   uuid,
  action  text NOT NULL CONSTRAINT action_log_action_format CHECK (action ~ '^[a-z]+(\.[a-z_]+)+$'),
  target  text NOT NULL DEFAULT '' CONSTRAINT action_log_target_len CHECK (length(target) <= 200),
  detail  jsonb NOT NULL DEFAULT '{}' CONSTRAINT action_log_detail_shape
          CHECK (jsonb_typeof(detail) = 'object' AND pg_column_size(detail) <= 4096)
);
CREATE INDEX action_log_at_idx ON audit.action_log (at);
COMMENT ON TABLE audit.action_log IS 'Audit log hanya-tambah; jangan menulis nama, email, atau koordinat ke detail';

-- +goose StatementBegin
CREATE FUNCTION audit.reject_change() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog
  AS $$ BEGIN RAISE EXCEPTION 'audit.action_log hanya bisa ditambah' USING ERRCODE = 'insufficient_privilege'; END $$;
-- +goose StatementEnd
CREATE TRIGGER action_log_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON audit.action_log
  FOR EACH STATEMENT EXECUTE FUNCTION audit.reject_change();

-- Row Level Security: siaga_akun hanya melihat dan mengubah baris akun yang
-- sedang dilayani, walaupun kueri core-api lupa menyaringnya.
ALTER TABLE core.account       ENABLE ROW LEVEL SECURITY;
ALTER TABLE core.saved_place   ENABLE ROW LEVEL SECURITY;
ALTER TABLE core.alert_setting ENABLE ROW LEVEL SECURITY;
ALTER TABLE alert.notification ENABLE ROW LEVEL SECURITY;
CREATE POLICY account_self ON core.account TO siaga_akun
  USING (id = (SELECT core.current_account())) WITH CHECK (id = (SELECT core.current_account()));
CREATE POLICY saved_place_self ON core.saved_place TO siaga_akun
  USING (account_id = (SELECT core.current_account())) WITH CHECK (account_id = (SELECT core.current_account()));
CREATE POLICY alert_setting_self ON core.alert_setting TO siaga_akun
  USING (account_id = (SELECT core.current_account())) WITH CHECK (account_id = (SELECT core.current_account()));
CREATE POLICY notification_self ON alert.notification TO siaga_akun
  USING (account_id = (SELECT core.current_account())) WITH CHECK (account_id = (SELECT core.current_account()));
CREATE POLICY notification_engine ON alert.notification TO siaga_alert USING (true) WITH CHECK (true);
CREATE POLICY notification_notifier ON alert.notification FOR SELECT TO siaga_notify USING (true);

GRANT USAGE ON SCHEMA core TO siaga_akun, siaga_alert;
GRANT USAGE ON SCHEMA alert TO siaga_akun, siaga_alert, siaga_notify;
GRANT USAGE ON SCHEMA audit TO siaga_akun;
GRANT EXECUTE ON FUNCTION core.current_account() TO siaga_akun;

-- Hak per kolom: id, pemilik, dan waktu dibuat tidak bisa diubah setelah tersimpan.
GRANT SELECT, INSERT, DELETE ON core.account, core.saved_place, core.alert_setting TO siaga_akun;
GRANT UPDATE (locale, drill, updated_at) ON core.account TO siaga_akun;
GRANT UPDATE (name, geom, region_code, updated_at) ON core.saved_place TO siaga_akun;
GRANT UPDATE (min_quake, min_weather, min_flood, min_fire, quiet_from, quiet_to, updated_at) ON core.alert_setting TO siaga_akun;
GRANT SELECT, UPDATE (read_at) ON alert.notification TO siaga_akun;
GRANT SELECT ON core.alert_target TO siaga_alert;
GRANT SELECT, INSERT ON alert.notification TO siaga_alert;
GRANT SELECT, INSERT, DELETE ON alert.outbox TO siaga_alert;
GRANT SELECT ON alert.notification TO siaga_notify;
GRANT INSERT (actor, action, target, detail) ON audit.action_log TO siaga_akun;

-- +goose Down
REVOKE USAGE ON SCHEMA audit FROM siaga_akun;
REVOKE USAGE ON SCHEMA alert FROM siaga_akun, siaga_alert, siaga_notify;
REVOKE USAGE ON SCHEMA core FROM siaga_akun, siaga_alert;
DROP TABLE audit.action_log;
DROP FUNCTION audit.reject_change();
DROP TABLE alert.outbox;
DROP TABLE alert.notification;
DROP VIEW core.alert_target;
DROP TABLE core.alert_setting;
DROP TABLE core.saved_place;
DROP TABLE core.account;
DROP DOMAIN core.label;
DROP FUNCTION core.current_account();
