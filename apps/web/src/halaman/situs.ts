/** Alamat publik situs, tanpa garis miring di akhir. */
export const SITUS = (process.env["NEXT_PUBLIC_SITE_URL"] ?? "http://localhost:3100").replace(
  /\/$/,
  "",
);
