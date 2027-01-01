package position

import (
	"errors"
	"testing"
	"time"
)

func TestRoundTrip(t *testing.T) {
	p := Position{Epoch: Epoch(time.Date(2027, 1, 1, 0, 0, 0, 0, time.UTC)), Seq: 42}
	got, err := Parse(p.String())
	if err != nil || got != p {
		t.Fatalf("%v %v", got, err)
	}
	if Epoch(time.UnixMilli(1)) == Epoch(time.UnixMilli(2)) {
		t.Fatal("epoch berbeda harus berbeda")
	}
}

func TestParseRejects(t *testing.T) {
	for _, s := range []string{"", "-", "abc", "abc-", "-5", "abc-x", "abc--1", "abc-1-2", "abc-99999999999999999999999"} {
		if _, err := Parse(s); !errors.Is(err, ErrInvalid) {
			t.Errorf("%q: %v", s, err)
		}
	}
}
