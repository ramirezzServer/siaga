package telemetry

import (
	"context"
	"testing"

	sdkmetric "go.opentelemetry.io/otel/sdk/metric"
	"go.opentelemetry.io/otel/sdk/metric/metricdata"

	"github.com/ramirezzServer/siaga/services/realtime-gateway/internal/app/hub"
)

func TestObserve(t *testing.T) {
	reader := sdkmetric.NewManualReader()
	mp := sdkmetric.NewMeterProvider(sdkmetric.WithReader(reader))
	_, err := Observe(mp.Meter(Scope), func() hub.Stats {
		return hub.Stats{Clients: map[string]int{"ws": 3}, Cells: 9, Events: 5, Delivered: 7, Replayed: 2, Resets: 1, Slow: 4, Rejected: 6}
	}, func() int64 { return 8 })
	if err != nil {
		t.Fatal(err)
	}
	var rm metricdata.ResourceMetrics
	if err := reader.Collect(context.Background(), &rm); err != nil {
		t.Fatal(err)
	}
	got := map[string]int64{}
	for _, m := range rm.ScopeMetrics[0].Metrics {
		var points []metricdata.DataPoint[int64]
		switch d := m.Data.(type) {
		case metricdata.Gauge[int64]:
			points = d.DataPoints
		case metricdata.Sum[int64]:
			points = d.DataPoints
		}
		for _, p := range points {
			key := m.Name
			for _, a := range p.Attributes.ToSlice() {
				key += "/" + a.Value.String()
			}
			got[key] = p.Value
		}
	}
	for key, want := range map[string]int64{
		"siaga.realtime.connections/ws": 3, "siaga.realtime.connections/sse": 0, "siaga.realtime.cells": 9,
		"siaga.realtime.events/accepted": 5, "siaga.realtime.events/invalid": 8,
		"siaga.realtime.deliveries/live": 7, "siaga.realtime.deliveries/replay": 2,
		"siaga.realtime.disruptions/slow": 4, "siaga.realtime.disruptions/reset": 1, "siaga.realtime.disruptions/rejected": 6,
	} {
		if v, ok := got[key]; !ok || v != want {
			t.Errorf("%s = %d (ada %v), ingin %d", key, v, ok, want)
		}
	}
}
