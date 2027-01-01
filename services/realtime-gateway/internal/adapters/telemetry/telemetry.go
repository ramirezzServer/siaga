// Package telemetry adalah metrik OpenTelemetry realtime-gateway yang dibaca
// dari statistik hub saat metrik dikumpulkan (ADR 0015, 0037).
package telemetry

import (
	"context"
	"errors"
	"fmt"

	"go.opentelemetry.io/otel/attribute"
	"go.opentelemetry.io/otel/metric"

	"github.com/ramirezzServer/siaga/services/realtime-gateway/internal/app/hub"
)

// Scope adalah nama instrumentasi realtime-gateway.
const Scope = "github.com/ramirezzServer/siaga/services/realtime-gateway"

// Observe mendaftarkan metrik. invalid adalah jumlah event yang dilewati.
func Observe(m metric.Meter, snap func() hub.Stats, invalid func() int64) (metric.Registration, error) {
	conns, err1 := m.Int64ObservableGauge("siaga.realtime.connections",
		metric.WithUnit("{connection}"), metric.WithDescription("Koneksi klien terbuka per jalur (ws, sse)."))
	cells, err2 := m.Int64ObservableGauge("siaga.realtime.cells",
		metric.WithUnit("{cell}"), metric.WithDescription("Sel H3 berbeda yang sedang dilanggani."))
	events, err3 := m.Int64ObservableCounter("siaga.realtime.events",
		metric.WithUnit("{event}"), metric.WithDescription("Event hazard yang dibaca dari stream: diterima hub atau dilewati."))
	deliveries, err4 := m.Int64ObservableCounter("siaga.realtime.deliveries",
		metric.WithUnit("{message}"), metric.WithDescription("Event yang diantrekan ke klien: langsung atau kirim ulang."))
	disruptions, err5 := m.Int64ObservableCounter("siaga.realtime.disruptions",
		metric.WithUnit("{event}"), metric.WithDescription("Klien yang diputus karena lambat, diminta memuat ulang, atau ditolak."))
	if err := errors.Join(err1, err2, err3, err4, err5); err != nil {
		return nil, fmt.Errorf("telemetry: instrumen: %w", err)
	}
	return m.RegisterCallback(func(_ context.Context, o metric.Observer) error {
		s := snap()
		for _, t := range []string{"ws", "sse"} {
			o.ObserveInt64(conns, int64(s.Clients[t]), metric.WithAttributes(attribute.String("transport", t)))
		}
		o.ObserveInt64(cells, int64(s.Cells))
		each := func(c metric.Int64ObservableCounter, key string, values map[string]int64) {
			for k, v := range values {
				o.ObserveInt64(c, v, metric.WithAttributes(attribute.String(key, k)))
			}
		}
		each(events, "result", map[string]int64{"accepted": s.Events, "invalid": invalid()})
		each(deliveries, "mode", map[string]int64{"live": s.Delivered, "replay": s.Replayed})
		each(disruptions, "reason", map[string]int64{"slow": s.Slow, "reset": s.Resets, "rejected": s.Rejected})
		return nil
	}, conns, cells, events, deliveries, disruptions)
}
