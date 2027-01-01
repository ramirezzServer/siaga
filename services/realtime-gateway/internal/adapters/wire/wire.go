// Package wire menulis dan membaca pesan protokol realtime sebagai JSON
// Protobuf (contracts/proto/siaga/realtime/v1).
package wire

import (
	"errors"
	"fmt"

	"google.golang.org/protobuf/encoding/protojson"

	realtimev1 "github.com/ramirezzServer/siaga/libs/go/contracts/gen/siaga/realtime/v1"
	"github.com/ramirezzServer/siaga/services/realtime-gateway/internal/app/hub"
	"github.com/ramirezzServer/siaga/services/realtime-gateway/internal/domain/h3cell"
)

// MaxCells adalah jumlah sel terbanyak per langganan.
const MaxCells = 512

// ErrMessage menandai pesan klien yang ditolak; isinya aman ditampilkan.
var ErrMessage = errors.New("pesan ditolak")

// Encoder memenuhi hub.Encoder.
type Encoder struct{}

var _ hub.Encoder = Encoder{}

// Encode menulis satu pesan. Pesan dibuat di kode ini sendiri, jadi galat
// serialisasi adalah bug dan dijadikan pesan Error.
func Encode(m *realtimev1.ServerMessage) []byte {
	b, err := protojson.Marshal(m)
	if err != nil {
		return []byte(`{"error":{"message":"galat internal"}}`)
	}
	return b
}

// Ready menutup balasan langganan.
func (Encoder) Ready(id string, replayed int) []byte {
	n := uint32(min(max(replayed, 0), 1<<30))
	return Encode(&realtimev1.ServerMessage{EventId: id, Payload: &realtimev1.ServerMessage_Ready{Ready: &realtimev1.Ready{Replayed: n}}})
}

// Heartbeat adalah tanda hidup.
func (Encoder) Heartbeat(id string) []byte {
	return Encode(&realtimev1.ServerMessage{EventId: id, Payload: &realtimev1.ServerMessage_Heartbeat{Heartbeat: &realtimev1.Heartbeat{}}})
}

// Reset meminta klien memuat ulang.
func (Encoder) Reset(id string, reason hub.ResetReason) []byte {
	r := realtimev1.ResetReason_RESET_REASON_UNSPECIFIED
	switch reason {
	case hub.ResetTooOld:
		r = realtimev1.ResetReason_RESET_REASON_TOO_OLD
	case hub.ResetTooMany:
		r = realtimev1.ResetReason_RESET_REASON_TOO_MANY
	case hub.ResetUnknownEvent:
		r = realtimev1.ResetReason_RESET_REASON_UNKNOWN_EVENT
	}
	return Encode(&realtimev1.ServerMessage{EventId: id, Payload: &realtimev1.ServerMessage_Reset_{Reset_: &realtimev1.Reset{Reason: r}}})
}

// Error memberi tahu klien bahwa pesannya ditolak.
func (Encoder) Error(id, message string) []byte {
	return Encode(&realtimev1.ServerMessage{EventId: id, Payload: &realtimev1.ServerMessage_Error{Error: &realtimev1.Rejection{Message: message}}})
}

// Subscription adalah permintaan langganan yang sudah diperiksa.
type Subscription struct {
	Cells       []h3cell.Cell
	LastEventID string
}

// DecodeClient membaca pesan klien. Field yang tidak dikenal diabaikan supaya
// klien lebih baru tetap bisa menyambung.
func DecodeClient(data []byte) (Subscription, error) {
	var m realtimev1.ClientMessage
	if err := (protojson.UnmarshalOptions{DiscardUnknown: true}).Unmarshal(data, &m); err != nil {
		return Subscription{}, fmt.Errorf("%w: bukan JSON ClientMessage", ErrMessage)
	}
	s := m.GetSubscribe()
	if s == nil {
		return Subscription{}, fmt.Errorf("%w: harus berisi subscribe", ErrMessage)
	}
	return NewSubscription(s.GetCells(), s.GetLastEventId())
}

// NewSubscription memeriksa daftar sel.
func NewSubscription(cells []string, last string) (Subscription, error) {
	if len(cells) > MaxCells {
		return Subscription{}, fmt.Errorf("%w: %d sel, paling banyak %d; padatkan dengan compactCells", ErrMessage, len(cells), MaxCells)
	}
	out := Subscription{LastEventID: last}
	for _, s := range cells {
		c, err := h3cell.Parse(s)
		if err != nil {
			return Subscription{}, fmt.Errorf("%w: %w", ErrMessage, err)
		}
		out.Cells = append(out.Cells, c)
	}
	return out, nil
}
