/** Alamat berkas di `public/`. Dipisah supaya pratinjau statis bisa memakai alamat relatif. */
export function aset(jalur: string): string {
  return `/${jalur}`;
}
