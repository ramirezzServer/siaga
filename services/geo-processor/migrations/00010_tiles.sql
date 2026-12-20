-- +goose Up
-- Sumber vector tile untuk Martin (fase 2b-1): fungsi tile per lapisan peta
-- publik, dibaca Martin dengan role siaga_tiles. Fungsi tinggal di schema
-- pemilik datanya, jadi perubahan tabel dan perubahan tile ada di migrasi
-- yang sama. Setiap lapisan punya fungsi *_features (baris fitur, bahan test)
-- dan fungsi tile_* (MVT) yang dipublikasikan Martin. Lihat ADR 0033.
--
-- Parameter query Martin (json, nilai sederhana tetap string):
--   at  waktu RFC 3339 dengan zona eksplisit, mis. 2026-12-20T03:00:00Z, untuk
--       time slider. Kosong = sekarang; di masa depan dipotong ke sekarang;
--       tidak valid = tile kosong (tidak menebak).

-- Waktu acuan tile dari parameter `at`. NULL berarti parameter tidak valid.
-- +goose StatementBegin
CREATE FUNCTION hazard.tile_at(query json) RETURNS timestamptz
LANGUAGE plpgsql STABLE PARALLEL SAFE AS $$
DECLARE
  raw text := query ->> 'at';
  t   timestamptz;
BEGIN
  IF raw IS NULL OR raw = '' THEN
    RETURN now();
  END IF;
  IF raw !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}(:[0-9]{2}(\.[0-9]{1,6})?)?(Z|[+-][0-9]{2}:[0-9]{2})$' THEN
    RETURN NULL;
  END IF;
  BEGIN
    t := raw::timestamptz;
  EXCEPTION WHEN others THEN
    RETURN NULL;
  END;
  RETURN LEAST(t, now());
END
$$;
-- +goose StatementEnd

COMMENT ON FUNCTION hazard.tile_at(json) IS 'Waktu acuan tile dari parameter at (RFC 3339, zona eksplisit); NULL bila tidak valid';

-- Kejadian yang tampil pada waktu `at`: sudah terjadi, belum kedaluwarsa atau
-- berakhir, bukan gabungan (sudah diwakili kejadian yang bertahan), bukan
-- tarikan sumber, dan bukan latihan.
-- +goose StatementBegin
CREATE FUNCTION hazard.tile_event_visible(e hazard.event, at timestamptz) RETURNS boolean
LANGUAGE sql STABLE PARALLEL SAFE AS $$
  SELECT e.status IN ('active', 'expired')
     AND NOT e.drill
     AND e.occurred_at <= at
     AND at < e.expires_at
     AND (e.ended_at IS NULL OR at < e.ended_at)
$$;
-- +goose StatementEnd

-- Batas wilayah. Tingkat mengikuti zoom: provinsi (z < 5), kabupaten/kota
-- (z 5–8), kecamatan (z 9–10), kelurahan/desa (z ≥ 11). Geometri disederhanakan
-- setengah piksel sebelum dipotong ke tile.
-- +goose StatementBegin
CREATE FUNCTION ref.tile_region_features(z integer, x integer, y integer)
RETURNS TABLE (geom geometry, label geometry, code text, name text, kind text, level smallint)
LANGUAGE sql STABLE PARALLEL SAFE AS $$
  WITH t AS (
    SELECT ST_TileEnvelope(z, x, y) AS env,
           ST_Transform(ST_TileEnvelope(z, x, y, margin => 64.0 / 4096), 4326) AS env4326,
           -- Lebar satu piksel tile 4096 dalam meter Web Mercator.
           40075016.68557849 / (2 ^ z) / 4096 AS px,
           CASE WHEN z < 5 THEN 1 WHEN z <= 8 THEN 2 WHEN z <= 10 THEN 3 ELSE 4 END::smallint AS lvl
  )
  SELECT ST_AsMVTGeom(ST_Simplify(ST_Transform(r.geom, 3857), t.px / 2, true), t.env, 4096, 64, true),
         ST_AsMVTGeom(ST_Transform(r.label_point, 3857), t.env, 4096, 0, true),
         r.code, r.name, r.kind, r.level
  FROM ref.region r, t
  WHERE z BETWEEN 0 AND 22
    AND r.level = t.lvl
    AND r.geom && t.env4326
  ORDER BY r.code
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION ref.tile_region(z integer, x integer, y integer) RETURNS bytea
LANGUAGE sql STABLE PARALLEL SAFE AS $$
  WITH f AS (SELECT * FROM ref.tile_region_features(z, x, y))
  SELECT coalesce((SELECT ST_AsMVT(a, 'wilayah', 4096, 'geom') FROM (
             SELECT geom, code, name, kind, level FROM f WHERE geom IS NOT NULL) a), '')
      || coalesce((SELECT ST_AsMVT(b, 'wilayah_label', 4096, 'geom') FROM (
             SELECT label AS geom, code, name, kind, level FROM f WHERE label IS NOT NULL) b), '')
$$;
-- +goose StatementEnd

-- Kejadian pada waktu `at`: titik lokasi dan area (lingkaran radius dirasakan
-- gempa, poligon CAP). Urut naik tingkat supaya yang paling berbahaya
-- digambar paling atas.
-- +goose StatementBegin
CREATE FUNCTION hazard.tile_event_features(z integer, x integer, y integer, at timestamptz)
RETURNS TABLE (
  geom geometry, area geometry, id text, kind text, level smallint, title text,
  occurred_at bigint, expires_at bigint, source text, magnitude double precision,
  depth_km double precision, tsunami text
)
LANGUAGE sql STABLE PARALLEL SAFE AS $$
  WITH t AS (
    SELECT ST_TileEnvelope(z, x, y) AS env,
           ST_Transform(ST_TileEnvelope(z, x, y, margin => 64.0 / 4096), 4326) AS env4326,
           40075016.68557849 / (2 ^ z) / 4096 AS px
  )
  SELECT ST_AsMVTGeom(ST_Transform(e.location, 3857), t.env, 4096, 64, true),
         CASE WHEN e.area && t.env4326 THEN
           ST_AsMVTGeom(ST_Simplify(ST_Transform(e.area, 3857), t.px / 2, true), t.env, 4096, 64, true)
         END,
         e.id::text, e.kind, e.level, e.title,
         extract(epoch FROM e.occurred_at)::bigint,
         extract(epoch FROM e.expires_at)::bigint,
         e.primary_source, q.magnitude, q.depth_km, q.tsunami
  FROM hazard.event e
  CROSS JOIN t
  LEFT JOIN hazard.quake q ON q.event_id = e.id
  WHERE at IS NOT NULL
    AND (e.location && t.env4326 OR e.area && t.env4326)
    AND hazard.tile_event_visible(e, at)
  ORDER BY e.level, e.occurred_at, e.id
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION hazard.tile_event(z integer, x integer, y integer, query json) RETURNS bytea
LANGUAGE sql STABLE PARALLEL SAFE AS $$
  WITH f AS (SELECT * FROM hazard.tile_event_features(z, x, y, hazard.tile_at(query)))
  SELECT coalesce((SELECT ST_AsMVT(a, 'kejadian_area', 4096, 'geom') FROM (
             SELECT area AS geom, id, kind, level FROM f WHERE area IS NOT NULL) a), '')
      || coalesce((SELECT ST_AsMVT(b, 'kejadian', 4096, 'geom') FROM (
             SELECT geom, id, kind, level, title, occurred_at, expires_at, source, magnitude, depth_km, tsunami
             FROM f WHERE geom IS NOT NULL) b), '')
$$;
-- +goose StatementEnd

-- Kelurahan/desa terdampak kejadian yang tampil pada waktu `at`. Satu fitur
-- per wilayah: tingkat tertinggi, jumlah kejadian, dan kejadian penentunya.
-- Hanya z ≥ 9: di bawahnya satu tile bisa memuat ribuan poligon kelurahan
-- (ratusan milidetik, ratusan KB), sedangkan peta cukup menampilkan area
-- kejadian.
-- +goose StatementBegin
CREATE FUNCTION hazard.tile_impact_features(z integer, x integer, y integer, at timestamptz)
RETURNS TABLE (
  geom geometry, code text, name text, level smallint, event_id text, event_kind text,
  events integer, within_felt boolean
)
LANGUAGE sql STABLE PARALLEL SAFE AS $$
  WITH t AS (
    SELECT ST_TileEnvelope(z, x, y) AS env,
           ST_Transform(ST_TileEnvelope(z, x, y, margin => 64.0 / 4096), 4326) AS env4326,
           40075016.68557849 / (2 ^ z) / 4096 AS px
  ),
  -- Wilayah di tile ini dulu (indeks GiST), baru kejadiannya.
  hit AS (
    SELECT r.code, r.name, r.geom, ir.level, ir.within_felt, e.id, e.kind, e.occurred_at
    FROM ref.region r
    CROSS JOIN t
    JOIN hazard.impact_region ir ON ir.region_code = r.code
    JOIN hazard.event e ON e.id = ir.event_id
    WHERE at IS NOT NULL
      AND z >= 9
      AND r.level = 4
      AND r.geom && t.env4326
      AND hazard.tile_event_visible(e, at)
  ),
  per_region AS (
    SELECT DISTINCT ON (code)
           code, name, geom, level, id, kind,
           count(*) OVER (PARTITION BY code)::integer AS events,
           bool_or(within_felt) OVER (PARTITION BY code) AS within_felt
    FROM hit
    ORDER BY code, level DESC, occurred_at DESC, id
  )
  SELECT ST_AsMVTGeom(ST_Simplify(ST_Transform(p.geom, 3857), t.px / 2, true), t.env, 4096, 64, true),
         p.code, p.name, p.level, p.id::text, p.kind, p.events, p.within_felt
  FROM per_region p
  CROSS JOIN t
  ORDER BY p.level, p.code
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION hazard.tile_impact(z integer, x integer, y integer, query json) RETURNS bytea
LANGUAGE sql STABLE PARALLEL SAFE AS $$
  SELECT coalesce((SELECT ST_AsMVT(a, 'terdampak', 4096, 'geom') FROM (
           SELECT * FROM hazard.tile_impact_features(z, x, y, hazard.tile_at(query)) WHERE geom IS NOT NULL) a), '')
$$;
-- +goose StatementEnd

-- Titik pantau banjir (sungai dan sub-DAS) dengan tingkat kejadian banjir
-- yang tampil pada waktu `at`; 0 bila tidak ada kejadian. has_threshold
-- false berarti titik belum punya ambang, jadi tingkatnya tidak pernah naik.
-- +goose StatementBegin
CREATE FUNCTION hazard.tile_river_features(z integer, x integer, y integer, at timestamptz)
RETURNS TABLE (
  geom geometry, id text, site_kind text, name text, river text, has_threshold boolean,
  level smallint, event_id text
)
LANGUAGE sql STABLE PARALLEL SAFE AS $$
  WITH t AS (
    SELECT ST_TileEnvelope(z, x, y) AS env,
           ST_Transform(ST_TileEnvelope(z, x, y, margin => 64.0 / 4096), 4326) AS env4326
  )
  SELECT ST_AsMVTGeom(ST_Transform(s.location, 3857), t.env, 4096, 64, true),
         s.id, s.kind, s.name, s.river,
         EXISTS (SELECT 1 FROM ref.discharge_threshold d WHERE d.site_id = s.id)
           OR EXISTS (SELECT 1 FROM ref.rainfall_threshold r WHERE r.site_id = s.id),
         coalesce(f.level, 0)::smallint, f.id::text
  FROM ts.site s
  CROSS JOIN t
  LEFT JOIN LATERAL (
    SELECT e.id, e.level
    FROM hazard.flood fl
    JOIN hazard.event e ON e.id = fl.event_id
    WHERE fl.site_id = s.id AND hazard.tile_event_visible(e, at)
    ORDER BY e.level DESC, e.occurred_at DESC, e.id
    LIMIT 1
  ) f ON true
  WHERE at IS NOT NULL
    AND s.kind IN ('river', 'catchment')
    AND s.location && t.env4326
  ORDER BY 7, s.id
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION hazard.tile_river(z integer, x integer, y integer, query json) RETURNS bytea
LANGUAGE sql STABLE PARALLEL SAFE AS $$
  SELECT coalesce((SELECT ST_AsMVT(a, 'sungai', 4096, 'geom') FROM (
           SELECT * FROM hazard.tile_river_features(z, x, y, hazard.tile_at(query)) WHERE geom IS NOT NULL) a), '')
$$;
-- +goose StatementEnd

-- Titik panas satelit 24 jam sebelum `at`, ditandai bila menjadi anggota
-- kejadian titik api.
-- +goose StatementBegin
CREATE FUNCTION ts.tile_hotspot_features(z integer, x integer, y integer, at timestamptz)
RETURNS TABLE (
  geom geometry, id text, detected_at bigint, product text, confidence text,
  frp_mw real, daytime boolean, event_id text
)
LANGUAGE sql STABLE PARALLEL SAFE AS $$
  WITH t AS (
    SELECT ST_TileEnvelope(z, x, y) AS env,
           ST_Transform(ST_TileEnvelope(z, x, y, margin => 64.0 / 4096), 4326) AS env4326
  )
  SELECT ST_AsMVTGeom(ST_Transform(h.location, 3857), t.env, 4096, 64, true),
         h.id, extract(epoch FROM h.detected_at)::bigint, h.product, h.confidence,
         h.frp_mw, h.daytime, fd.event_id::text
  FROM ts.hotspot h
  CROSS JOIN t
  LEFT JOIN hazard.fire_detection fd ON fd.detection_id = h.id
  WHERE at IS NOT NULL
    AND h.detected_at > at - interval '24 hours'
    AND h.detected_at <= at
    AND h.location && t.env4326
  ORDER BY h.detected_at, h.id
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION ts.tile_hotspot(z integer, x integer, y integer, query json) RETURNS bytea
LANGUAGE sql STABLE PARALLEL SAFE AS $$
  SELECT coalesce((SELECT ST_AsMVT(a, 'titik_api', 4096, 'geom') FROM (
           SELECT * FROM ts.tile_hotspot_features(z, x, y, hazard.tile_at(query)) WHERE geom IS NOT NULL) a), '')
$$;
-- +goose StatementEnd

-- Metadata TileJSON (digabung Martin dengan JSON Merge Patch).
COMMENT ON FUNCTION ref.tile_region(integer, integer, integer) IS
  '{"description": "Batas wilayah Kemendagri: provinsi sampai kelurahan/desa sesuai zoom", "attribution": "Batas wilayah: cahyadsn/wilayah_boundaries (MIT), Kepmendagri", "vector_layers": [{"id": "wilayah", "fields": {"code": "String", "name": "String", "kind": "String", "level": "Number"}}, {"id": "wilayah_label", "fields": {"code": "String", "name": "String", "kind": "String", "level": "Number"}}]}';
COMMENT ON FUNCTION hazard.tile_event(integer, integer, integer, json) IS
  '{"description": "Kejadian bahaya yang tampil pada waktu at (parameter at, RFC 3339)", "attribution": "BMKG, USGS, NASA FIRMS, Open-Meteo", "vector_layers": [{"id": "kejadian", "fields": {"id": "String", "kind": "String", "level": "Number", "title": "String", "occurred_at": "Number", "expires_at": "Number", "source": "String", "magnitude": "Number", "depth_km": "Number", "tsunami": "String"}}, {"id": "kejadian_area", "fields": {"id": "String", "kind": "String", "level": "Number"}}]}';
COMMENT ON FUNCTION hazard.tile_impact(integer, integer, integer, json) IS
  '{"description": "Estimasi kelurahan/desa terdampak kejadian yang tampil pada waktu at", "vector_layers": [{"id": "terdampak", "fields": {"code": "String", "name": "String", "level": "Number", "event_id": "String", "event_kind": "String", "events": "Number", "within_felt": "Boolean"}}]}';
COMMENT ON FUNCTION hazard.tile_river(integer, integer, integer, json) IS
  '{"description": "Titik pantau banjir dan tingkat potensi banjir pada waktu at", "attribution": "Open-Meteo (GloFAS, ECMWF IFS), CC BY 4.0", "vector_layers": [{"id": "sungai", "fields": {"id": "String", "site_kind": "String", "name": "String", "river": "String", "has_threshold": "Boolean", "level": "Number", "event_id": "String"}}]}';
COMMENT ON FUNCTION ts.tile_hotspot(integer, integer, integer, json) IS
  '{"description": "Titik panas satelit 24 jam sebelum waktu at", "attribution": "NASA FIRMS", "vector_layers": [{"id": "titik_api", "fields": {"id": "String", "detected_at": "Number", "product": "String", "confidence": "String", "frp_mw": "Number", "daytime": "Boolean", "event_id": "String"}}]}';

-- Hanya Martin (siaga_tiles) yang memanggil fungsi tile; fungsi baru di
-- PostgreSQL bisa dieksekusi PUBLIC secara bawaan.
REVOKE EXECUTE ON FUNCTION
  hazard.tile_at(json),
  hazard.tile_event_visible(hazard.event, timestamptz),
  ref.tile_region_features(integer, integer, integer),
  ref.tile_region(integer, integer, integer),
  hazard.tile_event_features(integer, integer, integer, timestamptz),
  hazard.tile_event(integer, integer, integer, json),
  hazard.tile_impact_features(integer, integer, integer, timestamptz),
  hazard.tile_impact(integer, integer, integer, json),
  hazard.tile_river_features(integer, integer, integer, timestamptz),
  hazard.tile_river(integer, integer, integer, json),
  ts.tile_hotspot_features(integer, integer, integer, timestamptz),
  ts.tile_hotspot(integer, integer, integer, json)
FROM PUBLIC;
GRANT EXECUTE ON FUNCTION
  hazard.tile_at(json),
  hazard.tile_event_visible(hazard.event, timestamptz),
  ref.tile_region_features(integer, integer, integer),
  ref.tile_region(integer, integer, integer),
  hazard.tile_event_features(integer, integer, integer, timestamptz),
  hazard.tile_event(integer, integer, integer, json),
  hazard.tile_impact_features(integer, integer, integer, timestamptz),
  hazard.tile_impact(integer, integer, integer, json),
  hazard.tile_river_features(integer, integer, integer, timestamptz),
  hazard.tile_river(integer, integer, integer, json),
  ts.tile_hotspot_features(integer, integer, integer, timestamptz),
  ts.tile_hotspot(integer, integer, integer, json)
TO siaga_tiles;

-- +goose Down
DROP FUNCTION ts.tile_hotspot(integer, integer, integer, json);
DROP FUNCTION ts.tile_hotspot_features(integer, integer, integer, timestamptz);
DROP FUNCTION hazard.tile_river(integer, integer, integer, json);
DROP FUNCTION hazard.tile_river_features(integer, integer, integer, timestamptz);
DROP FUNCTION hazard.tile_impact(integer, integer, integer, json);
DROP FUNCTION hazard.tile_impact_features(integer, integer, integer, timestamptz);
DROP FUNCTION hazard.tile_event(integer, integer, integer, json);
DROP FUNCTION hazard.tile_event_features(integer, integer, integer, timestamptz);
DROP FUNCTION ref.tile_region(integer, integer, integer);
DROP FUNCTION ref.tile_region_features(integer, integer, integer);
DROP FUNCTION hazard.tile_event_visible(hazard.event, timestamptz);
DROP FUNCTION hazard.tile_at(json);
