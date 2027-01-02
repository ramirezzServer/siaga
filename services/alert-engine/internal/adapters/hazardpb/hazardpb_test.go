package hazardpb

import (
	"errors"
	"testing"
	"time"

	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/types/known/timestamppb"

	commonv1 "github.com/ramirezzServer/siaga/libs/go/contracts/gen/siaga/common/v1"
	hazardv1 "github.com/ramirezzServer/siaga/libs/go/contracts/gen/siaga/hazard/v1"
	"github.com/ramirezzServer/siaga/services/alert-engine/internal/domain/rule"
)

func hazard() *hazardv1.Hazard {
	at := time.Date(2027, 1, 2, 3, 0, 0, 0, time.UTC)
	return &hazardv1.Hazard{
		Id: "5b0c6a1e-2f0a-5f0e-9a7b-0123456789ab", Kind: hazardv1.HazardKind_HAZARD_KIND_EARTHQUAKE, Level: 3, Revision: 4,
		OccurredAt: timestamppb.New(at), ExpiresAt: timestamppb.New(at.Add(time.Hour)), Location: &commonv1.Point{Latitude: -6.9, Longitude: 107.6},
		Detail: &hazardv1.Hazard_Earthquake{Earthquake: &hazardv1.EarthquakeDetail{Magnitude: 5, FeltRadiusKm: 100, TsunamiPotential: true}},
	}
}

func encode(t testing.TB, m proto.Message) []byte {
	b, err := proto.Marshal(m)
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func TestDecode(t *testing.T) {
	e, ok, err := Decode("hazard.quake.updated", encode(t, &hazardv1.HazardUpdated{Hazard: hazard()}))
	if err != nil || !ok || e.Kind != rule.Quake || e.Level != rule.Siaga || e.Revision != 4 || !e.Tsunami || e.Drill || e.Magnitude != 5 {
		t.Fatalf("%+v %v %v", e, ok, err)
	}
	h := hazard()
	h.PrimarySource = hazardv1.Source_SOURCE_DRILL
	if e, _, _ = Decode("hazard.quake.created", encode(t, &hazardv1.HazardCreated{Hazard: h})); !e.Drill {
		t.Error("sumber latihan tanpa bendera drill harus dianggap latihan")
	}
	h = hazard()
	h.Detail = &hazardv1.Hazard_Weather{Weather: &hazardv1.WeatherWarningDetail{}}
	for _, g := range []string{
		`{"type":"MultiPolygon","coordinates":[[[[107,-7],[108,-7],[108,-6],[107,-7]]]]}`,
		`{"type":"Polygon","coordinates":[[[107,-7],[108,-7],[108,-6],[107,-7]]]}`,
	} {
		h.AreaGeojson = g
		if e, ok, err = Decode("hazard.weather.created", encode(t, &hazardv1.HazardCreated{Hazard: h})); err != nil || !ok || len(e.Area) != 1 || e.Area[0][0][0].Lat != -7 {
			t.Errorf("%s: %+v %v", g, e.Area, err)
		}
	}
	h.Detail = &hazardv1.Hazard_Flood{Flood: &hazardv1.FloodDetail{SiteId: "river:citarum-nanjung"}}
	if e, _, err = Decode("hazard.flood.created", encode(t, &hazardv1.HazardCreated{Hazard: h})); err != nil || e.Site != "river:citarum-nanjung" {
		t.Errorf("banjir: %+v %v", e, err)
	}
	h.Detail = &hazardv1.Hazard_Fire{Fire: &hazardv1.FireDetail{Detections: []*hazardv1.FireMember{{Location: h.Location}, {}}}}
	if e, _, err = Decode("hazard.fire.created", encode(t, &hazardv1.HazardCreated{Hazard: h})); err != nil || len(e.Detections) != 1 {
		t.Errorf("titik api: %+v %v", e, err)
	}
	h.Kind = hazardv1.HazardKind_HAZARD_KIND_AIR_QUALITY
	for s, m := range map[string]proto.Message{"hazard.aq.created": &hazardv1.HazardCreated{Hazard: h}, "hazard.quake.expired": &hazardv1.HazardExpired{}} {
		if _, ok, err = Decode(s, encode(t, m)); ok || err != nil {
			t.Errorf("%s harus dilewati: %v %v", s, ok, err)
		}
	}
}

func TestDecodeRejects(t *testing.T) {
	for name, mutate := range map[string]func(*hazardv1.Hazard){
		"id":          func(h *hazardv1.Hazard) { h.Id = "x" },
		"waktu":       func(h *hazardv1.Hazard) { h.ExpiresAt = nil },
		"lokasi":      func(h *hazardv1.Hazard) { h.Location = nil },
		"revisi":      func(h *hazardv1.Hazard) { h.Revision = 0 },
		"detail":      func(h *hazardv1.Hazard) { h.Detail = nil },
		"magnitudo":   func(h *hazardv1.Hazard) { h.GetEarthquake().Magnitude = 99 },
		"area kosong": func(h *hazardv1.Hazard) { h.Detail = &hazardv1.Hazard_Weather{} },
		"area titik": func(h *hazardv1.Hazard) {
			h.Detail, h.AreaGeojson = &hazardv1.Hazard_Weather{}, `{"type":"Point","coordinates":[1,2]}`
		},
	} {
		h := hazard()
		mutate(h)
		if _, _, err := Decode("hazard.quake.created", encode(t, &hazardv1.HazardCreated{Hazard: h})); !errors.Is(err, ErrDecode) {
			t.Errorf("%s: %v", name, err)
		}
	}
	for _, s := range []string{"hazard.quake.created", "hazard.quake.updated", "hazard.quake.lain"} {
		if _, _, err := Decode(s, nil); !errors.Is(err, ErrDecode) {
			t.Errorf("%s kosong: %v", s, err)
		}
	}
}

// Pesan apa pun tidak boleh membuat layanan panic.
func FuzzDecode(f *testing.F) {
	f.Add(encode(f, &hazardv1.HazardCreated{Hazard: hazard()}))
	f.Fuzz(func(t *testing.T, b []byte) {
		if e, ok, err := Decode("hazard.quake.created", b); ok && (err != nil || e.Validate() != nil) {
			t.Errorf("kejadian tidak valid lolos: %+v", e)
		}
	})
}
