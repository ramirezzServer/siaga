// Command latihan menyuntikkan gempa simulasi (US-16) lewat jalur yang sama
// dengan gempa nyata: disimpan di hazard.event, lalu diterbitkan geo-processor
// yang sedang berjalan. Hanya akun yang ikut mode latihan yang diberi tahu.
//
//	DATABASE_URL=... latihan -magnitudo 5.6 -lat -6.86 -lon 107.01 -kedalaman 10 -tempat "Cianjur"
package main

import (
	"context"
	"crypto/rand"
	"errors"
	"flag"
	"fmt"
	"os"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/ramirezzServer/siaga/services/geo-processor/internal/adapters/hazardpb"
	"github.com/ramirezzServer/siaga/services/geo-processor/internal/adapters/postgres"
	"github.com/ramirezzServer/siaga/services/geo-processor/internal/app/quakes"
	"github.com/ramirezzServer/siaga/services/geo-processor/internal/domain/quake"
)

func main() {
	if err := run(os.Args[1:], os.Getenv("DATABASE_URL")); err != nil {
		fmt.Fprintln(os.Stderr, "latihan:", err)
		os.Exit(1)
	}
}

func run(args []string, dbURL string) error {
	r := quake.DrillRequest{Nonce: rand.Text()}
	fs := flag.NewFlagSet("latihan", flag.ContinueOnError)
	fs.Float64Var(&r.Magnitude, "magnitudo", 5.6, "magnitudo 3..9")
	fs.Float64Var(&r.Latitude, "lat", -6.86, "lintang episenter")
	fs.Float64Var(&r.Longitude, "lon", 107.01, "bujur episenter")
	fs.Float64Var(&r.DepthKm, "kedalaman", 10, "kedalaman (km)")
	fs.StringVar(&r.Place, "tempat", "Kabupaten Cianjur", "nama tempat di judul")
	if err := fs.Parse(args); err != nil {
		return err
	}
	if dbURL == "" {
		return errors.New("DATABASE_URL kosong; jalankan lewat make latihan")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	pool, err := pgxpool.New(ctx, dbURL)
	if err != nil {
		return err
	}
	defer pool.Close()
	svc, err := quakes.New(postgres.NewQuakeStore(pool), hazardpb.Encoder{}, quake.DefaultRules(), quake.DefaultPolicy(), time.Now)
	if err != nil {
		return err
	}
	a, err := svc.Drill(ctx, r)
	if err != nil {
		return err
	}
	fmt.Printf("%s\n  id %s, tingkat %s, %d kelurahan/desa, berakhir %s\n", a.Title, a.ID, a.Level, len(a.Impacts), a.ExpiresAt.Local().Format("15.04"))
	fmt.Println("Terbit dalam beberapa detik bila geo-processor berjalan (make publik atau make geo).")
	return nil
}
