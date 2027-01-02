// Package natsjs menarik hazard.* dari JetStream untuk alert-engine.
package natsjs

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"strconv"
	"strings"
	"sync/atomic"
	"time"

	"github.com/nats-io/nats.go"
	"github.com/nats-io/nats.go/jetstream"
	"go.opentelemetry.io/otel"
	"go.opentelemetry.io/otel/codes"
	"go.opentelemetry.io/otel/metric"

	"github.com/ramirezzServer/siaga/libs/go/contracts/streams"
	"github.com/ramirezzServer/siaga/libs/go/platform/natsx"
)

const (
	service = "alert-engine"
	// Scope adalah nama instrumentasi paket ini.
	Scope = "github.com/ramirezzServer/siaga/services/alert-engine/natsjs"
)

// ErrPermanent menandai galat yang akan terulang persis; pesannya ke DLQ.
var ErrPermanent = errors.New("galat permanen")

// Handler memproses satu pesan. Galat selain ErrPermanent dicoba lagi tanpa
// batas jumlah: peringatan tidak boleh hilang hanya karena database mati lebih
// lama dari beberapa percobaan. Pengulangannya berhenti sendiri begitu
// kejadiannya berakhir.
type Handler func(ctx context.Context, subject string, data []byte) error

// Stats adalah statistik untuk /status.
type Stats struct {
	Handled, Retried, DeadLettered atomic.Int64
	LastHandled                    atomic.Int64 // unix detik
}

// Consumer menjalankan Handler untuk setiap pesan.
type Consumer struct {
	js      jetstream.JetStream
	handle  Handler
	log     *slog.Logger
	latency metric.Float64Histogram
	Stats   Stats
}

// Config adalah durable consumer alert-engine di stream HAZARD.
func Config() jetstream.ConsumerConfig {
	return jetstream.ConsumerConfig{
		Durable:        service,
		Description:    "alert-engine: pencocokan kejadian bahaya dengan lokasi tersimpan",
		FilterSubjects: []string{"hazard.*.created", "hazard.*.updated"},
		// Dari awal retensi: kejadian lama disaring menurut status dan waktunya,
		// jadi tidak ada yang terlewat saat consumer pertama kali dibuat.
		DeliverPolicy: jetstream.DeliverAllPolicy,
		AckPolicy:     jetstream.AckExplicitPolicy,
		AckWait:       60 * time.Second,
		MaxDeliver:    -1,
		// Satu pesan yang sedang menunggu percobaan ulang tidak menahan yang lain.
		MaxAckPending: 64,
	}
}

// New membuat Consumer.
func New(js jetstream.JetStream, h Handler, log *slog.Logger) (*Consumer, error) {
	lat, err := otel.GetMeterProvider().Meter(Scope).Float64Histogram("siaga.alert.decision.latency",
		metric.WithUnit("s"), metric.WithDescription("Dari kejadian disimpan di stream HAZARD sampai peringatannya tersimpan."),
		metric.WithExplicitBucketBoundaries(0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30, 60, 300))
	if err != nil {
		return nil, fmt.Errorf("instrumen: %w", err)
	}
	return &Consumer{js: js, handle: h, log: log, latency: lat}, nil
}

// Run memproses pesan sampai ctx selesai; putus dan stream yang belum ada
// dicoba lagi.
func (c *Consumer) Run(ctx context.Context) {
	for ctx.Err() == nil {
		if err := c.read(ctx); err != nil && ctx.Err() == nil {
			c.log.WarnContext(ctx, "aliran hazard terputus; dicoba lagi", slog.Any("error", err))
		}
		select {
		case <-ctx.Done():
		case <-time.After(2 * time.Second):
		}
	}
}

func (c *Consumer) read(ctx context.Context) error {
	setup, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	if _, err := natsx.EnsureStream(setup, c.js, streams.DLQ, service); err != nil {
		return err
	}
	cons, err := c.js.CreateOrUpdateConsumer(setup, streams.Hazard.Name, Config())
	if err != nil {
		return fmt.Errorf("consumer: %w", err)
	}
	it, err := cons.Messages(jetstream.PullMaxMessages(16))
	if err != nil {
		return fmt.Errorf("membuka aliran: %w", err)
	}
	defer context.AfterFunc(ctx, it.Stop)()
	defer it.Stop()
	for {
		msg, err := it.Next()
		if err != nil {
			return fmt.Errorf("menarik pesan: %w", err)
		}
		c.one(ctx, msg)
	}
}

func (c *Consumer) one(ctx context.Context, msg jetstream.Msg) {
	ctx, span := natsx.StartProcess(ctx, msg.Subject(), service, msg.Headers())
	defer span.End()
	meta, err := msg.Metadata()
	if err != nil {
		c.log.ErrorContext(ctx, "pesan tanpa metadata", slog.Any("error", err))
		_ = msg.Term()
		return
	}
	attrs := []any{slog.String("subject", msg.Subject()), slog.Uint64("stream_seq", meta.Sequence.Stream), slog.Uint64("delivered", meta.NumDelivered)}
	// Di bawah AckWait, supaya pesan tidak dikirim ulang selagi masih diproses.
	work, cancel := context.WithTimeout(ctx, 45*time.Second)
	err = c.safe(work, msg)
	cancel()
	switch {
	case err == nil:
		if err := msg.DoubleAck(ctx); err != nil {
			c.log.WarnContext(ctx, "ack gagal; pesan akan diulang tanpa efek ganda", append(attrs, slog.Any("error", err))...)
		}
		c.Stats.Handled.Add(1)
		c.Stats.LastHandled.Store(time.Now().Unix())
		c.latency.Record(context.WithoutCancel(ctx), max(0, time.Since(meta.Timestamp).Seconds()))
	case errors.Is(err, ErrPermanent):
		span.RecordError(err)
		span.SetStatus(codes.Error, "dead-letter")
		if dlqErr := c.deadLetter(ctx, msg, meta, err); dlqErr != nil {
			c.log.ErrorContext(ctx, "gagal memindah pesan ke DLQ; dicoba ulang", append(attrs, slog.Any("error", dlqErr))...)
			_ = msg.NakWithDelay(5 * time.Second)
			return
		}
		c.Stats.DeadLettered.Add(1)
		c.log.ErrorContext(ctx, "pesan dipindah ke DLQ", append(attrs, slog.Any("error", err))...)
		_ = msg.Term()
	default:
		span.RecordError(err)
		c.Stats.Retried.Add(1)
		delay := Backoff(meta.NumDelivered)
		c.log.WarnContext(ctx, "galat sementara; dicoba ulang", append(attrs, slog.Duration("delay", delay), slog.Any("error", err))...)
		_ = msg.NakWithDelay(delay)
	}
}

// safe mengubah panic menjadi galat permanen: satu kejadian yang memicu bug
// tidak boleh mematikan peringatan untuk kejadian lain berulang-ulang.
func (c *Consumer) safe(ctx context.Context, msg jetstream.Msg) (err error) {
	defer func() {
		if r := recover(); r != nil {
			err = fmt.Errorf("%w: panic: %v", ErrPermanent, r)
		}
	}()
	return c.handle(ctx, msg.Subject(), msg.Data())
}

// Backoff adalah jeda sebelum pengiriman berikutnya: 1, 2, 4, 8, lalu 15 detik.
func Backoff(delivered uint64) time.Duration {
	if delivered > 4 {
		return 15 * time.Second
	}
	return time.Second << max(delivered, 1) / 2
}

// deadLetter menyalin pesan ke DLQ dengan header di docs/events.md.
func (c *Consumer) deadLetter(ctx context.Context, msg jetstream.Msg, meta *jetstream.MsgMetadata, reason error) error {
	subject, err := streams.DLQSubject(service)
	if err != nil {
		return err
	}
	seq := strconv.FormatUint(meta.Sequence.Stream, 10)
	m := nats.NewMsg(subject)
	m.Data = msg.Data()
	text := strings.ToValidUTF8(strings.NewReplacer("\r", " ", "\n", " | ").Replace(reason.Error()), "?")
	for k, v := range map[string]string{
		jetstream.MsgIDHeader: service + ":" + meta.Stream + ":" + seq,
		"Siaga-Dlq-Subject":   msg.Subject(), "Siaga-Dlq-Stream": meta.Stream, "Siaga-Dlq-Sequence": seq,
		"Siaga-Dlq-Consumer": service, "Siaga-Dlq-Delivered": strconv.FormatUint(meta.NumDelivered, 10),
		"Siaga-Dlq-Error": strings.ToValidUTF8(text[:min(len(text), 512)], ""),
	} {
		m.Header.Set(k, v)
	}
	_, err = c.js.PublishMsg(ctx, m, jetstream.WithExpectStream(streams.DLQ.Name))
	return err
}
