//go:build integration

package main

import (
	"context"
	"io"
	"log/slog"
	"net"
	"os"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/nats-io/nats.go/jetstream"
	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/types/known/timestamppb"

	commonv1 "github.com/ramirezzServer/siaga/libs/go/contracts/gen/siaga/common/v1"
	hazardv1 "github.com/ramirezzServer/siaga/libs/go/contracts/gen/siaga/hazard/v1"
	"github.com/ramirezzServer/siaga/libs/go/contracts/streams"
	"github.com/ramirezzServer/siaga/libs/go/platform/natsx"
	"github.com/ramirezzServer/siaga/libs/go/platform/natsx/natstest"
)

// Uji ujung ke ujung dengan role database yang sebenarnya: hazard.quake.* masuk
// JetStream, peringatan tersimpan tepat satu per pengguna, juga setelah layanan
// dimulai ulang dan pesannya datang lagi. Kejadian dan akun uji dihapus di akhir.
type bench struct {
	t              *testing.T
	ctx            context.Context
	geo, akun, own *pgxpool.Pool
	js             jetstream.JetStream
	natsURL        string
}

func TestAlertsEndToEnd(t *testing.T) {
	url := func(k string) string {
		v := os.Getenv(k)
		if v == "" {
			t.Skip(k + " tidak diisi")
		}
		return v
	}
	geoURL, akunURL, alertURL := url("SIAGA_TEST_DATABASE_URL"), url("SIAGA_TEST_AKUN_DATABASE_URL"), url("SIAGA_TEST_ALERT_DATABASE_URL")
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	quiet := slog.New(slog.NewTextHandler(io.Discard, nil))
	b := &bench{t: t, ctx: ctx, geo: open(t, geoURL), akun: open(t, akunURL), own: open(t, alertURL), natsURL: natstest.RunServer(t)}
	nc, err := natsx.Connect(b.natsURL, "geo-palsu", quiet)
	if err != nil {
		t.Fatal(err)
	}
	defer nc.Close()
	b.js, _ = jetstream.New(nc)
	if _, err := natsx.EnsureStream(ctx, b.js, streams.Hazard, "geo-processor"); err != nil {
		t.Fatal(err)
	}
	start := func() (stop func()) {
		runCtx, cancel := context.WithCancel(ctx)
		ln, err := (&net.ListenConfig{}).Listen(ctx, "tcp", "127.0.0.1:0")
		if err != nil {
			t.Fatal(err)
		}
		done := make(chan error, 1)
		go func() { done <- serve(runCtx, settings{databaseURL: alertURL, natsURL: b.natsURL}, ln, quiet) }()
		return func() {
			cancel()
			if err := <-done; err != nil {
				t.Errorf("serve: %v", err)
			}
		}
	}

	near, far, trainee := b.account(-6.91, 107.61, false), b.account(-6.3, 108.3, false), b.account(-6.92, 107.62, true)
	now := time.Now().UTC()
	stop := start()

	// 1. Gempa baru: satu notifikasi untuk yang dekat, tidak untuk yang jauh.
	q := b.quake(now.Add(-time.Minute), 4.6, 40, false)
	b.publish(q, streams.Created)
	b.publish(q, streams.Created) // pesan ganda dengan Msg-Id lain
	b.drain()
	b.want("gempa baru", near, 1, 1, "new")
	b.want("gempa baru, peserta latihan tetap warga", trainee, 1, 1, "new")
	b.want("gempa baru, jauh", far, 0, 0, "")

	// 2. Layanan mati, pesan datang lagi, layanan hidup: tetap satu.
	stop()
	b.publish(q, streams.Updated)
	stop = start()
	b.drain()
	b.want("setelah dimulai ulang", near, 1, 1, "new")

	// 3. Naik tingkat mengirim sekali lagi; turun tingkat tidak.
	b.revise(q, 2, 6.2)
	b.publish(q, streams.Updated)
	b.drain()
	b.want("naik tingkat", near, 2, 2, "escalated")
	b.revise(q, 3, 4.6)
	b.publish(q, streams.Updated)
	b.drain()
	b.want("turun tingkat", near, 2, 2, "escalated")

	// 4. Susulan dalam 10 menit hanya masuk kotak masuk.
	after := b.quake(now.Add(-30*time.Second), 4.6, 40, false)
	b.publish(after, streams.Created)
	b.drain()
	b.want("susulan", near, 3, 2, "aftershock")

	// 5. Latihan hanya untuk peserta, dan tidak ditelan gempa nyata tadi.
	before, recruit := b.count(trainee), b.account(-6.93, 107.6, true)
	drill := b.quake(now.Add(-20*time.Second), 6.5, 300, true)
	b.publish(drill, streams.Created)
	b.drain()
	b.want("latihan, bukan peserta", near, 3, 2, "aftershock")
	b.want("latihan, peserta", trainee, before+1, -1, "new")
	// Gempa nyata sebesar latihannya, di menit yang sama, tetap dikirim.
	b.publish(b.quake(now.Add(-10*time.Second), 6.5, 60, false), streams.Created)
	b.drain()
	b.want("gempa nyata saat latihan", recruit, 2, 2, "new")

	// 6. Pesan dengan angka lama dan kejadian yang ditarik tidak mengirim apa pun.
	far2 := b.account(-7.3, 108.2, false)
	stale := b.quake(now.Add(-2*time.Hour), 6.8, 400, false)
	b.revise(stale, 2, 3.0)
	stale.Revision, stale.GetEarthquake().Magnitude, stale.GetEarthquake().FeltRadiusKm = 1, 6.8, 400
	b.publish(stale, streams.Created)
	gone := b.quake(now.Add(-time.Hour), 6.8, 400, false)
	b.exec(b.geo, `UPDATE hazard.event SET status = 'retracted', ended_at = now() WHERE id = $1`, gone.GetId())
	b.publish(gone, streams.Created)
	b.drain()
	b.want("revisi lama dan kejadian ditarik", far2, 0, 0, "")

	// 7. Gempa yang baru diproses setelah laptop lama mati: kotak masuk saja.
	old := b.quake(now.Add(-time.Hour), 6.8, 400, false)
	b.publish(old, streams.Created)
	b.drain()
	b.want("gempa basi", far2, 1, 0, "stale")

	// 8. Pesan rusak masuk DLQ dan tidak menahan pesan berikutnya.
	if _, err := b.js.Publish(ctx, "hazard.quake.created", []byte{0xff, 0x01}); err != nil {
		t.Fatal(err)
	}
	b.drain()
	dlq, err := b.js.Stream(ctx, streams.DLQ.Name)
	if err != nil {
		t.Fatal(err)
	}
	if n := dlq.CachedInfo().State.Msgs; n != 1 {
		t.Errorf("DLQ berisi %d pesan, seharusnya 1", n)
	}
	stop()

	// 9. Hapus akun menghapus peringatan dan kiriman yang masih antre.
	b.forget(near)
	if n := b.count(near); n != 0 {
		t.Errorf("%d peringatan tersisa setelah akun dihapus", n)
	}
}

func open(t *testing.T, url string) *pgxpool.Pool {
	t.Helper()
	p, err := pgxpool.New(context.Background(), url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(p.Close)
	return p
}

func (b *bench) exec(p *pgxpool.Pool, q string, args ...any) {
	b.t.Helper()
	if _, err := p.Exec(b.ctx, q, args...); err != nil {
		b.t.Fatalf("%s: %v", q, err)
	}
}

// as menjalankan perintah sebagai pemilik akun, seperti core-api.
func (b *bench) as(id uuid.UUID, q string, args ...any) {
	b.t.Helper()
	tx, err := b.akun.Begin(context.Background())
	if err == nil {
		_, err = tx.Exec(context.Background(), "SELECT set_config('siaga.account_id', $1, true)", id.String())
	}
	if err == nil {
		_, err = tx.Exec(context.Background(), q, args...)
	}
	if err == nil {
		err = tx.Commit(context.Background())
	}
	if err != nil {
		b.t.Fatalf("%s: %v", q, err)
	}
}

func (b *bench) account(lat, lon float64, drill bool) uuid.UUID {
	id := uuid.New()
	b.as(id, `INSERT INTO core.account (id, drill) VALUES ($1, $2)`, id, drill)
	b.t.Cleanup(func() { b.forget(id) })
	b.as(id, `INSERT INTO core.saved_place (account_id, slot, name, geom, region_code)
		VALUES ($1, 1, 'Rumah', ST_SetSRID(ST_MakePoint($2, $3), 4326), '32.73.01.1001')`, id, lon, lat)
	return id
}

func (b *bench) forget(id uuid.UUID) { b.as(id, `DELETE FROM core.account`) }

func (b *bench) quake(at time.Time, mag, felt float64, drill bool) *hazardv1.Hazard {
	h := &hazardv1.Hazard{
		Id: uuid.NewString(), Kind: hazardv1.HazardKind_HAZARD_KIND_EARTHQUAKE, Level: hazardv1.AlertLevel_ALERT_LEVEL_SIAGA,
		OccurredAt: timestamppb.New(at), ExpiresAt: timestamppb.New(at.Add(6 * time.Hour)), Drill: drill, Revision: 1,
		Location: &commonv1.Point{Latitude: -6.9, Longitude: 107.6},
		Detail:   &hazardv1.Hazard_Earthquake{Earthquake: &hazardv1.EarthquakeDetail{Magnitude: mag, DepthKm: 10, FeltRadiusKm: felt}},
	}
	b.exec(b.geo, `INSERT INTO hazard.event (id, kind, level, primary_source, source_event_id, occurred_at, detected_at, expires_at,
		location, title, summary, drill, revision, content_sha256)
		VALUES ($1::uuid, 'quake', 3, 'drill', 'uji-alert', $2, $2, $3, ST_SetSRID(ST_MakePoint(107.6, -6.9), 4326), 'uji', '', $4, 1, decode(repeat('00', 32), 'hex'))`,
		h.GetId(), at, at.Add(6*time.Hour), drill)
	b.t.Cleanup(func() { _, _ = b.geo.Exec(context.Background(), `DELETE FROM hazard.event WHERE id = $1`, h.GetId()) })
	return h
}

func (b *bench) revise(h *hazardv1.Hazard, rev uint32, mag float64) {
	h.Revision, h.GetEarthquake().Magnitude = rev, mag
	b.exec(b.geo, `UPDATE hazard.event SET revision = $2 WHERE id = $1`, h.GetId(), rev)
}

func (b *bench) publish(h *hazardv1.Hazard, tr streams.Transition) {
	b.t.Helper()
	var m proto.Message = &hazardv1.HazardCreated{Hazard: h}
	if tr == streams.Updated {
		m = &hazardv1.HazardUpdated{Hazard: h}
	}
	data, err := proto.Marshal(m)
	if err != nil {
		b.t.Fatal(err)
	}
	if _, err := b.js.Publish(b.ctx, "hazard.quake."+string(tr), data); err != nil {
		b.t.Fatal(err)
	}
}

// drain menunggu sampai semua pesan selesai diproses.
func (b *bench) drain() {
	b.t.Helper()
	st, err := b.js.Stream(b.ctx, streams.Hazard.Name)
	if err != nil {
		b.t.Fatal(err)
	}
	last := st.CachedInfo().State.LastSeq
	for {
		// AckFloor, bukan NumPending: yang terakhir sempat nol sebelum pesan baru dihitung.
		if c, err := b.js.Consumer(b.ctx, streams.Hazard.Name, service); err == nil && c.CachedInfo().AckFloor.Stream >= last {
			return
		}
		select {
		case <-b.ctx.Done():
			b.t.Fatal("pesan tidak selesai diproses")
		case <-time.After(20 * time.Millisecond):
		}
	}
}

func (b *bench) count(id uuid.UUID) (n int) {
	b.t.Helper()
	if err := b.own.QueryRow(context.Background(), `SELECT count(*) FROM alert.notification WHERE account_id = $1`, id).Scan(&n); err != nil {
		b.t.Fatal(err)
	}
	return n
}

// want memeriksa jumlah notifikasi, jumlah antrean kirim (-1 = lewati), dan
// alasan yang terakhir.
func (b *bench) want(what string, id uuid.UUID, total, queued int, last string) {
	b.t.Helper()
	var outbox int
	var reason string
	err := b.own.QueryRow(b.ctx, `SELECT (SELECT count(*) FROM alert.outbox o JOIN alert.notification n ON n.id = o.notification_id WHERE n.account_id = $1),
		coalesce((SELECT reason FROM alert.notification WHERE account_id = $1 ORDER BY created_at DESC LIMIT 1), '')`, id).Scan(&outbox, &reason)
	if err != nil {
		b.t.Fatal(err)
	}
	if n := b.count(id); n != total || (queued >= 0 && outbox != queued) || reason != last {
		b.t.Errorf("%s: %d notifikasi, %d antre, alasan %q; seharusnya %d, %d, %q", what, n, outbox, reason, total, queued, last)
	}
}
