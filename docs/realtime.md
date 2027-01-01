# Protokol realtime

Dilayani realtime-gateway (ADR 0037). Semua pesan adalah JSON Protobuf dari `contracts/proto/siaga/realtime/v1/realtime.proto`; di TypeScript: `fromJson(ServerMessageSchema, …)` dari `@siaga/contracts`. Nama field JSON memakai camelCase, nilai bawaan (0, kosong) tidak ditulis.

| Jalur     | Alamat                                                    | Kapan dipakai                                           |
| --------- | --------------------------------------------------------- | ------------------------------------------------------- |
| WebSocket | `GET /v1/ws`                                              | Utama; area bisa diganti tanpa menyambung ulang         |
| SSE       | `GET /v1/events?cells=<sel>,<sel>&last_event_id=<posisi>` | Cadangan bila WebSocket diblokir; satu area per koneksi |

## Urutan klien

1. Sambungkan WebSocket dan kirim `subscribe` dalam 10 detik.
2. Tunggu `ready`, **lalu** ambil keadaan awal lewat `GET /v1/hazards`. Perubahan yang datang selama pengambilan diterapkan menurut `revision`.
3. Simpan `eventId` dari setiap pesan, apa pun jenisnya.
4. Saat putus, sambungkan ulang dengan jeda acak yang membesar, lalu kirim `subscribe` dengan `lastEventId`. Yang terlewat datang dulu, `ready` menutupnya.
5. Bila menerima `reset`, ulangi langkah 2.
6. Bila tidak ada pesan apa pun selama 60 detik, anggap koneksi mati.

Dengan SSE, `EventSource` mengurus langkah 3 dan 4 sendiri lewat `Last-Event-ID`.

## Pesan klien

```json
{ "subscribe": { "cells": ["868c1479fffffff"], "lastEventId": "mk1x2y3z-118" } }
```

`cells` berisi indeks H3 resolusi 2–6, paling banyak 512; kosong berarti seluruh wilayah pantauan. `subscribe` berikutnya menggantikan yang lama. Saat peta digeser, kirim paling sering sekali per detik.

## Pesan gateway

```json
{ "eventId": "mk1x2y3z-118", "ready": { "replayed": 2 } }
{ "eventId": "mk1x2y3z-119", "hazard": { "change": "CHANGE_CREATED", "hazardId": "…", "kind": "HAZARD_KIND_EARTHQUAKE", "revision": 1, "level": "ALERT_LEVEL_SIAGA", "location": { "latitude": -7.2, "longitude": 107.5 }, "title": "…", "occurredAt": "2027-01-01T15:00:00Z", "expiresAt": "2027-01-01T21:00:00Z" } }
{ "eventId": "mk1x2y3z-120", "hazard": { "change": "CHANGE_EXPIRED", "hazardId": "…", "kind": "HAZARD_KIND_EARTHQUAKE", "revision": 4, "expiredAt": "2027-01-01T21:00:00Z", "reason": "EXPIRY_REASON_ELAPSED" } }
{ "eventId": "mk1x2y3z-120", "heartbeat": {} }
{ "eventId": "mk1x2y3z-120", "reset": { "reason": "RESET_REASON_TOO_OLD" } }
{ "eventId": "mk1x2y3z-120", "error": { "message": "…" } }
```

- `hazard` adalah ringkasan. Detail dan kelurahan terdampak diambil lewat `GET /v1/hazards/{id}`.
- Abaikan `revision` yang tidak lebih besar dari yang sudah dimiliki. Kejadian yang sudah berakhir bisa aktif lagi lewat `CHANGE_UPDATED`.
- Kejadian di tepi area bisa ikut terkirim, dan `CHANGE_EXPIRED` bisa datang untuk kejadian yang tidak pernah diterima; keduanya aman diabaikan.
- `heartbeat` datang tiap 25 detik dan ikut memajukan `eventId`.

## Penutupan koneksi

| Kode WebSocket | Arti                                                   | Tindakan klien                  |
| -------------- | ------------------------------------------------------ | ------------------------------- |
| 1001           | Layanan berhenti atau diperbarui                       | Sambungkan ulang                |
| 1008           | Tidak berlangganan dalam 10 detik, atau terlalu sering | Perbaiki klien, jangan diulangi |
| 1013           | Klien terlalu lambat membaca                           | Sambungkan ulang dengan posisi  |

Sebelum tersambung: 400 (sel tidak valid, SSE), 403 (asal halaman tidak terdaftar), 503 (riwayat belum dimuat atau koneksi penuh, dengan `Retry-After`).
