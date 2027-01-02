package natsjs

import (
	"testing"
	"time"
)

func TestBackoff(t *testing.T) {
	for n, want := range map[uint64]time.Duration{0: 1, 1: 1, 2: 2, 3: 4, 4: 8, 5: 15, 1 << 40: 15} {
		if got := Backoff(n); got != want*time.Second {
			t.Errorf("percobaan %d: %v, seharusnya %v", n, got, want*time.Second)
		}
	}
}
