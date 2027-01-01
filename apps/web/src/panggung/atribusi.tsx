function Rinci({ satelit }: { satelit: boolean }) {
  return (
    <>
      {satelit && (
        <>
          <a href="https://s2maps.eu" target="_blank" rel="noreferrer">
            Sentinel-2 cloudless
          </a>{" "}
          oleh EOX, berisi data Copernicus Sentinel 2023 (CC BY-NC-SA 4.0).{" "}
        </>
      )}
      Medan:{" "}
      <a
        href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md"
        target="_blank"
        rel="noreferrer"
      >
        Terrain Tiles
      </a>
      .{" "}
      <a href="https://openfreemap.org" target="_blank" rel="noreferrer">
        OpenFreeMap
      </a>{" "}
      © OpenMapTiles, data{" "}
      <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
        OpenStreetMap
      </a>
    </>
  );
}

/** Atribusi yang diwajibkan lisensi sumber peta; di layar sempit rinciannya dibuka dengan ketukan. */
export function Atribusi({ satelit }: { satelit: boolean }) {
  return (
    <>
      <p className="atribusi atribusi-lebar">
        <Rinci satelit={satelit} />
      </p>
      <details className="atribusi atribusi-sempit">
        <summary>{satelit ? "© EOX Sentinel-2, OpenStreetMap" : "© OpenStreetMap"}</summary>
        <Rinci satelit={satelit} />
      </details>
    </>
  );
}
