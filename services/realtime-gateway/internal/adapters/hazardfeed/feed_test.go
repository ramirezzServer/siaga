package hazardfeed

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"sync"
	"testing"
	"time"

	"github.com/nats-io/nats.go"
	"github.com/nats-io/nats.go/jetstream"
	"google.golang.org/protobuf/encoding/protojson"
	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/types/known/timestamppb"

	commonv1 "github.com/ramirezzServer/siaga/libs/go/contracts/gen/siaga/common/v1"
	hazardv1 "github.com/ramirezzServer/siaga/libs/go/contracts/gen/siaga/hazard/v1"
	realtimev1 "github.com/ramirezzServer/siaga/libs/go/contracts/gen/siaga/realtime/v1"
	"github.com/ramirezzServer/siaga/libs/go/contracts/streams"
	"github.com/ramirezzServer/siaga/libs/go/platform/natsx"
	"github.com/ramirezzServer/siaga/libs/go/platform/natsx/natstest"
	"github.com/ramirezzServer/siaga/services/realtime-gateway/internal/app/hub"
	"github.com/ramirezzServer/siaga/services/realtime-gateway/internal/domain/position"
)

var at = time.Date(2027, 1, 1, 15, 0, 0, 0, time.UTC)

func quake(id string) *hazardv1.Hazard {
	return &hazardv1.Hazard{
		Id: id, Kind: hazardv1.HazardKind_HAZARD_KIND_EARTHQUAKE, Level: hazardv1.AlertLevel_ALERT_LEVEL_SIAGA, Title: "Gempa M 5,1",
		OccurredAt: timestamppb.New(at), ExpiresAt: timestamppb.New(at.Add(6 * time.Hour)), Revision: 2,
		Location: &commonv1.Point{Latitude: -7.2, Longitude: 107.5},
		Detail:   &hazardv1.Hazard_Earthquake{Earthquake: &hazardv1.EarthquakeDetail{Magnitude: 5.1, FeltRadiusKm: 80}},
	}
}

func encode(t *testing.T, m proto.Message) []byte {
	t.Helper()
	b, err := proto.Marshal(m)
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func change(t *testing.T, ev hub.Event) *realtimev1.HazardChange {
	t.Helper()
	var m realtimev1.ServerMessage
	if err := protojson.Unmarshal(ev.Data, &m); err != nil {
		t.Fatal(err)
	}
	if m.GetEventId() != "e-7" {
		t.Fatal(m.GetEventId())
	}
	return m.GetHazard()
}

func TestDecode(t *testing.T) {
	pos := position.Position{Epoch: "e", Seq: 7}
	ev, err := Decode("hazard.quake.updated", encode(t, &hazardv1.HazardUpdated{Hazard: quake("q"), PreviousLevel: hazardv1.AlertLevel_ALERT_LEVEL_INFO}), pos, at)
	if err != nil {
		t.Fatal(err)
	}
	c := change(t, ev)
	if ev.Seq != 7 || !ev.At.Equal(at) || ev.HazardID != "q" || ev.Hidden || ev.Area.RadiusKm != 80 || c.GetChange() != realtimev1.Change_CHANGE_UPDATED ||
		c.GetPreviousLevel() != hazardv1.AlertLevel_ALERT_LEVEL_INFO || c.GetLevel() != hazardv1.AlertLevel_ALERT_LEVEL_SIAGA || c.GetRevision() != 2 ||
		c.GetTitle() != "Gempa M 5,1" || !c.GetOccurredAt().AsTime().Equal(at) || c.GetLocation().GetLatitude() != -7.2 {
		t.Fatalf("%+v %v", ev, c)
	}

	warning := quake("w")
	warning.Detail, warning.Drill = nil, true
	warning.AreaGeojson = `{"type":"MultiPolygon","coordinates":[[[[107,-7],[108,-7],[108,-6]]]]}`
	if ev, err = Decode("hazard.weather.created", encode(t, &hazardv1.HazardCreated{Hazard: warning}), pos, at); err != nil || !ev.Hidden || len(ev.Area.Polygons) != 1 {
		t.Fatalf("%+v %v", ev, err)
	}

	fire := quake("f")
	fire.Detail = &hazardv1.Hazard_Fire{Fire: &hazardv1.FireDetail{Detections: []*hazardv1.FireMember{
		{Location: &commonv1.Point{Latitude: -7.2, Longitude: 107.5}}, {Location: &commonv1.Point{Latitude: -7.3, Longitude: 107.5}},
	}}}
	if ev, err = Decode("hazard.fire.created", encode(t, &hazardv1.HazardCreated{Hazard: fire}), pos, at); err != nil || ev.Area.RadiusKm < 11 || ev.Area.RadiusKm > 11.3 {
		t.Fatalf("radius titik api %+v %v", ev.Area, err)
	}

	ev, err = Decode("hazard.quake.expired", encode(t, &hazardv1.HazardExpired{
		HazardId: "q", Kind: hazardv1.HazardKind_HAZARD_KIND_EARTHQUAKE, ExpiredAt: timestamppb.New(at),
		Reason: hazardv1.ExpiryReason_EXPIRY_REASON_MERGED, MergedIntoHazardId: "r", Revision: 4,
	}), pos, at)
	if err != nil {
		t.Fatal(err)
	}
	if c = change(t, ev); ev.Area != nil || c.GetChange() != realtimev1.Change_CHANGE_EXPIRED || c.GetMergedIntoHazardId() != "r" || c.GetRevision() != 4 ||
		c.GetReason() != hazardv1.ExpiryReason_EXPIRY_REASON_MERGED {
		t.Fatalf("%+v %v", ev, c)
	}

	noPlace, badArea := quake("x"), quake("x")
	noPlace.Location, badArea.AreaGeojson = nil, "{"
	for name, in := range map[string]struct {
		subject string
		data    []byte
	}{
		"bukan protobuf":   {"hazard.quake.created", []byte("\xff\xff")},
		"kosong":           {"hazard.quake.updated", nil},
		"tanpa lokasi":     {"hazard.quake.created", encode(t, &hazardv1.HazardCreated{Hazard: noPlace})},
		"area rusak":       {"hazard.quake.created", encode(t, &hazardv1.HazardCreated{Hazard: badArea})},
		"expired tanpa ID": {"hazard.quake.expired", nil},
		"transisi lain":    {"hazard.quake.hilang", nil},
	} {
		if _, err := Decode(in.subject, in.data, pos, at); !errors.Is(err, ErrDecode) {
			t.Errorf("%s: %v", name, err)
		}
	}
}

// sink mencatat panggilan seperti hub.
type sink struct {
	mu     sync.Mutex
	pos    position.Position
	ids    []string
	rebase int
	ready  bool
}

func (s *sink) Rebase(epoch string, floor uint64) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.pos, s.rebase, s.ids = position.Position{Epoch: epoch, Seq: floor}, s.rebase+1, nil
}

func (s *sink) Publish(ev hub.Event) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.pos.Seq, s.ids = ev.Seq, append(s.ids, ev.HazardID)
}

func (s *sink) CaughtUp() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.ready = true
}

func (s *sink) Position() position.Position {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.pos
}

func (s *sink) view() string {
	s.mu.Lock()
	defer s.mu.Unlock()
	return fmt.Sprint(s.ids, " rebase=", s.rebase, " ready=", s.ready)
}

func wait(t *testing.T, s *sink, want string) {
	t.Helper()
	deadline := time.Now().Add(15 * time.Second)
	for s.view() != want {
		if time.Now().After(deadline) {
			t.Fatalf("keadaan %q, ingin %q", s.view(), want)
		}
		time.Sleep(10 * time.Millisecond)
	}
}

func TestFeedFollowsStream(t *testing.T) {
	url := natstest.RunServer(t)
	nc, err := nats.Connect(url)
	if err != nil {
		t.Fatal(err)
	}
	defer nc.Close()
	js, err := jetstream.New(nc)
	if err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	publish := func(id string) {
		t.Helper()
		if _, err := js.Publish(ctx, "hazard.quake.created", encode(t, &hazardv1.HazardCreated{Hazard: quake(id)})); err != nil {
			t.Fatal(err)
		}
	}
	start := func(s *sink, history time.Duration) (stop func()) {
		t.Helper()
		f, err := New(js, s, history, slog.New(slog.DiscardHandler))
		if err != nil {
			t.Fatal(err)
		}
		f.retry, f.recheck = 20*time.Millisecond, 50*time.Millisecond
		ctx, cancel := context.WithCancel(ctx)
		done := make(chan struct{})
		go func() { defer close(done); f.Run(ctx) }()
		return func() {
			cancel()
			select {
			case <-done:
			case <-time.After(5 * time.Second):
				t.Fatal("feed tidak berhenti")
			}
		}
	}

	// Stream belum ada: menunggu. Begitu dibuat (kosong), langsung siap.
	s := &sink{}
	stop := start(s, time.Hour)
	time.Sleep(50 * time.Millisecond)
	if got := s.view(); got != "[] rebase=0 ready=false" {
		t.Fatal(got)
	}
	if _, err := natsx.EnsureStream(ctx, js, streams.Hazard, "geo-processor"); err != nil {
		t.Fatal(err)
	}
	wait(t, s, "[] rebase=1 ready=true")
	publish("a")
	if _, err := js.Publish(ctx, "hazard.quake.created", []byte("\xff")); err != nil { // rusak: dilewati
		t.Fatal(err)
	}
	publish("b")
	wait(t, s, "[a b] rebase=1 ready=true")
	stop()

	// Menyambung lagi dengan posisi lama: lanjut, tidak mengulang.
	publish("c")
	stop = start(s, time.Hour)
	wait(t, s, "[a b c] rebase=1 ready=true")

	// Instance baru memuat riwayat; yang lebih tua dari jendela dilewati.
	old := &sink{}
	stopOld := start(old, time.Hour)
	wait(t, old, "[a b c] rebase=1 ready=true")
	stopOld()
	time.Sleep(300 * time.Millisecond)
	publish("d")
	recent := &sink{}
	stopRecent := start(recent, 200*time.Millisecond)
	wait(t, recent, "[d] rebase=1 ready=true")
	stopRecent()
	wait(t, s, "[a b c d] rebase=1 ready=true")

	// Stream dibuat ulang: nomor urut mulai lagi dari 1.
	if err := js.DeleteStream(ctx, streams.Hazard.Name); err != nil {
		t.Fatal(err)
	}
	if _, err := natsx.EnsureStream(ctx, js, streams.Hazard, "geo-processor"); err != nil {
		t.Fatal(err)
	}
	publish("e")
	wait(t, s, "[e] rebase=2 ready=true")
	publish("f")
	wait(t, s, "[e f] rebase=2 ready=true")
	stop()
}
