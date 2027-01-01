// Package position berisi penanda posisi klien di aliran event.
package position

import (
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"
)

// ErrInvalid menandai event_id yang tidak bisa dibaca.
var ErrInvalid = errors.New("event_id tidak valid")

// Position adalah nomor urut pesan di satu pembuatan stream. Epoch ikut
// dicatat karena nomor urut mulai lagi dari 1 bila stream dibuat ulang; tanpa
// itu klien lama akan dianggap sudah menerima event yang belum pernah ada.
type Position struct {
	Epoch string
	Seq   uint64
}

// Epoch membentuk penanda dari waktu pembuatan stream.
func Epoch(created time.Time) string { return strconv.FormatInt(created.UnixMilli(), 36) }

// String mengembalikan bentuk "<epoch>-<seq>".
func (p Position) String() string { return p.Epoch + "-" + strconv.FormatUint(p.Seq, 10) }

// Parse membaca hasil String.
func Parse(s string) (Position, error) {
	epoch, seq, ok := strings.Cut(s, "-")
	n, err := strconv.ParseUint(seq, 10, 64)
	if !ok || err != nil || epoch == "" || len(s) > 64 {
		return Position{}, fmt.Errorf("%w: %.64q", ErrInvalid, s)
	}
	return Position{Epoch: epoch, Seq: n}, nil
}
