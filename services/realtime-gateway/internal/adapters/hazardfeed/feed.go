package hazardfeed

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"sync/atomic"
	"time"

	"github.com/nats-io/nats.go/jetstream"
	"go.opentelemetry.io/otel"
	"go.opentelemetry.io/otel/codes"
	"go.opentelemetry.io/otel/metric"

	"github.com/ramirezzServer/siaga/libs/go/contracts/streams"
	"github.com/ramirezzServer/siaga/libs/go/platform/natsx"
	"github.com/ramirezzServer/siaga/services/realtime-gateway/internal/app/hub"
	"github.com/ramirezzServer/siaga/services/realtime-gateway/internal/domain/position"
)

// Scope adalah nama instrumentasi paket ini.
const Scope = "github.com/ramirezzServer/siaga/services/realtime-gateway/hazardfeed"

// Sink menerima event (dipenuhi *hub.Hub).
type Sink interface {
	Rebase(epoch string, floor uint64)
	Publish(ev hub.Event)
	CaughtUp()
	Position() position.Position
}

// Feed membaca stream HAZARD dengan ordered consumer: sementara, tanpa ack,
// satu per instance gateway, jadi instance bisa ditambah tanpa koordinasi.
type Feed struct {
	js      jetstream.JetStream
	sink    Sink
	history time.Duration
	retry   time.Duration // jeda sebelum membuka ulang
	recheck time.Duration // jeda memeriksa apakah stream dibuat ulang
	log     *slog.Logger
	latency metric.Float64Histogram
	invalid atomic.Int64
}

// New membuat pembaca yang memuat riwayat sepanjang history.
func New(js jetstream.JetStream, sink Sink, history time.Duration, log *slog.Logger) (*Feed, error) {
	h, err := otel.GetMeterProvider().Meter(Scope).Float64Histogram("siaga.realtime.broadcast.latency",
		metric.WithUnit("s"), metric.WithDescription("Dari event hazard disimpan di stream sampai diantrekan ke semua klien."),
		metric.WithExplicitBucketBoundaries(0.001, 0.0025, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10))
	if err != nil {
		return nil, fmt.Errorf("instrumen siaran: %w", err)
	}
	return &Feed{js: js, sink: sink, history: history, retry: 2 * time.Second, recheck: 30 * time.Second, log: log, latency: h}, nil
}

// Invalid adalah jumlah pesan yang dilewati karena tidak bisa dibaca.
func (f *Feed) Invalid() int64 { return f.invalid.Load() }

// Run membaca sampai ctx selesai. NATS yang putus atau stream yang belum ada
// dicoba lagi; posisi dilanjutkan, bukan diulang dari awal.
func (f *Feed) Run(ctx context.Context) {
	for ctx.Err() == nil {
		if err := f.read(ctx); err != nil && ctx.Err() == nil {
			f.log.Warn("aliran hazard terputus; dicoba lagi", slog.Any("error", err))
		}
		select {
		case <-ctx.Done():
		case <-time.After(f.retry):
		}
	}
}

func (f *Feed) read(ctx context.Context) error {
	setup, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	stream, err := f.js.Stream(setup, streams.Hazard.Name)
	if err != nil {
		return fmt.Errorf("stream %s: %w", streams.Hazard.Name, err)
	}
	info := stream.CachedInfo()
	epoch := position.Epoch(info.Created)
	cfg := jetstream.OrderedConsumerConfig{DeliverPolicy: jetstream.DeliverByStartSequencePolicy, MaxResetAttempts: 5}
	pos := f.sink.Position()
	if pos.Epoch != epoch || pos.Seq > info.State.LastSeq {
		start, err := f.firstSince(setup, stream, info.State, time.Now().Add(-f.history))
		if err != nil {
			return err
		}
		pos = position.Position{Epoch: epoch, Seq: start - 1}
		f.sink.Rebase(epoch, pos.Seq)
	}
	cfg.OptStartSeq = pos.Seq + 1
	target := info.State.LastSeq
	loading := pos.Seq < target
	if !loading {
		f.caughtUp(target)
	}
	cons, err := stream.OrderedConsumer(setup, cfg)
	if err != nil {
		return fmt.Errorf("consumer: %w", err)
	}
	it, err := cons.Messages()
	if err != nil {
		return fmt.Errorf("membuka aliran: %w", err)
	}
	defer context.AfterFunc(ctx, it.Stop)()
	defer it.Stop()
	// Ordered consumer membuat ulang dirinya tanpa memberi tahu bila stream
	// dihapus lalu dibuat lagi, dan akan menunggu nomor urut lama yang tidak
	// pernah datang. Karena itu waktu pembuatan stream diperiksa berkala.
	watch, stopWatch := context.WithCancel(ctx)
	defer stopWatch()
	var recreated atomic.Bool
	go func() {
		t := time.NewTicker(f.recheck)
		defer t.Stop()
		for {
			select {
			case <-watch.Done():
				return
			case <-t.C:
				if now, err := f.js.Stream(watch, streams.Hazard.Name); err == nil && position.Epoch(now.CachedInfo().Created) != epoch {
					recreated.Store(true)
					it.Stop()
					return
				}
			}
		}
	}()
	for {
		msg, err := it.Next()
		if err != nil {
			if recreated.Load() {
				return errors.New("stream dibuat ulang")
			}
			return fmt.Errorf("membaca pesan: %w", err)
		}
		meta, err := msg.Metadata()
		if err != nil {
			return fmt.Errorf("metadata pesan: %w", err)
		}
		f.handle(ctx, msg, epoch, meta, meta.Sequence.Stream > target)
		if loading && (meta.Sequence.Stream >= target || meta.NumPending == 0) {
			loading = false
			f.caughtUp(meta.Sequence.Stream)
		}
	}
}

func (f *Feed) caughtUp(head uint64) {
	f.sink.CaughtUp()
	f.log.Info("riwayat hazard dimuat", slog.Uint64("posisi", head))
}

// firstSince mencari nomor urut pertama yang disimpan sejak since dengan
// pencarian biner; waktu simpan tidak pernah mundur di satu stream.
func (f *Feed) firstSince(ctx context.Context, s jetstream.Stream, st jetstream.StreamState, since time.Time) (uint64, error) {
	lo, hi := st.FirstSeq, st.LastSeq+1
	if st.Msgs == 0 {
		return hi, nil
	}
	for lo < hi {
		mid := lo + (hi-lo)/2
		m, err := s.GetMsg(ctx, mid)
		switch {
		case errors.Is(err, jetstream.ErrMsgNotFound): // terhapus: anggap lama
			lo = mid + 1
		case err != nil:
			return 0, fmt.Errorf("membaca pesan %d: %w", mid, err)
		case m.Time.Before(since):
			lo = mid + 1
		default:
			hi = mid
		}
	}
	return lo, nil
}

// handle meneruskan satu pesan. Pesan rusak dicatat dan dilewati: siaran ini
// turunan, keadaan sebenarnya tetap bisa diambil lewat REST.
func (f *Feed) handle(ctx context.Context, msg jetstream.Msg, epoch string, meta *jetstream.MsgMetadata, live bool) {
	pos := position.Position{Epoch: epoch, Seq: meta.Sequence.Stream}
	if !live {
		_ = f.forward(msg, pos, meta.Timestamp) // sudah dicatat
		return
	}
	ctx, span := natsx.StartProcess(ctx, msg.Subject(), "realtime-gateway", msg.Headers())
	defer span.End()
	if err := f.forward(msg, pos, meta.Timestamp); err != nil {
		span.RecordError(err)
		span.SetStatus(codes.Error, "pesan dilewati")
		return
	}
	f.latency.Record(ctx, max(0, time.Since(meta.Timestamp).Seconds()))
}

func (f *Feed) forward(msg jetstream.Msg, pos position.Position, at time.Time) error {
	ev, err := Decode(msg.Subject(), msg.Data(), pos, at)
	if err != nil {
		f.invalid.Add(1)
		f.log.Error("event hazard dilewati", slog.Uint64("seq", pos.Seq), slog.Any("error", err))
		return err
	}
	f.sink.Publish(ev)
	return nil
}
