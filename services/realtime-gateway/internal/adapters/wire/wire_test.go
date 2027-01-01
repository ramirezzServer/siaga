package wire

import (
	"errors"
	"strings"
	"testing"

	"google.golang.org/protobuf/encoding/protojson"

	realtimev1 "github.com/ramirezzServer/siaga/libs/go/contracts/gen/siaga/realtime/v1"
	"github.com/ramirezzServer/siaga/services/realtime-gateway/internal/app/hub"
)

func parse(t *testing.T, b []byte) *realtimev1.ServerMessage {
	t.Helper()
	var m realtimev1.ServerMessage
	if err := protojson.Unmarshal(b, &m); err != nil {
		t.Fatalf("%s: %v", b, err)
	}
	if m.GetEventId() != "e-1" {
		t.Fatalf("event_id %q", m.GetEventId())
	}
	return &m
}

func TestEncoder(t *testing.T) {
	var e Encoder
	if n := parse(t, e.Ready("e-1", 3)).GetReady().GetReplayed(); n != 3 {
		t.Fatal(n)
	}
	if parse(t, e.Heartbeat("e-1")).GetHeartbeat() == nil {
		t.Fatal("heartbeat")
	}
	if m := parse(t, e.Error("e-1", "salah")).GetError().GetMessage(); m != "salah" {
		t.Fatal(m)
	}
	for in, want := range map[hub.ResetReason]realtimev1.ResetReason{
		hub.ResetTooOld: 1, hub.ResetTooMany: 2, hub.ResetUnknownEvent: 3, 99: 0,
	} {
		if got := parse(t, e.Reset("e-1", in)).GetReset_().GetReason(); got != want {
			t.Errorf("%d = %v", in, got)
		}
	}
	if b := Encode(&realtimev1.ServerMessage{EventId: "\xff"}); !strings.Contains(string(b), "internal") {
		t.Fatalf("galat serialisasi: %s", b)
	}
}

func TestDecodeClient(t *testing.T) {
	s, err := DecodeClient([]byte(`{"subscribe":{"cells":["868c1479fffffff"],"lastEventId":"e-9"},"baru":1}`))
	if err != nil || len(s.Cells) != 1 || s.LastEventID != "e-9" {
		t.Fatalf("%+v %v", s, err)
	}
	many := `{"subscribe":{"cells":["` + strings.Repeat(`868c1479fffffff","`, MaxCells) + `868c1479fffffff"]}}`
	for name, in := range map[string]string{
		"bukan JSON": "halo", "kosong": "{}", "sel rusak": `{"subscribe":{"cells":["x"]}}`, "terlalu banyak": many,
	} {
		if _, err := DecodeClient([]byte(in)); !errors.Is(err, ErrMessage) {
			t.Errorf("%s: %v", name, err)
		}
	}
}
