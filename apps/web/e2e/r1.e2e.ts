import { expect, SERVER, test } from "./bantu";

const rincian = (n: number) => `/kejadian/0192f0c0-0000-7000-8000-${String(n).padStart(12, "0")}`;

test.afterEach(async ({ request }) => {
  await request.get(`${SERVER}/uji/mati?ya=0`);
  await request.get(`${SERVER}/uji/ulang`);
});

test("US-01: semua bahaya aktif tampil tanpa login dan tiap lapisan bisa dimatikan", async ({
  page,
}) => {
  await page.goto("/peta");
  const panel = page.getByRole("complementary", { name: "Kejadian" });
  await expect(panel.getByText("Potensi banjir Cisanggarung", { exact: true })).toBeVisible();
  await expect(panel.getByText(/Gempa M4,8, 20.km barat daya Kabupaten Purwakarta/)).toBeVisible();
  await expect(panel.getByText("Hujan Lebat disertai Petir di Jawa Barat")).toBeVisible();
  await expect(panel).toContainText("BMKG");

  const sungai = page.getByRole("button", { name: "Sungai", exact: true });
  await expect(sungai).toHaveAttribute("aria-pressed", "true");
  await sungai.click();
  await expect(panel.getByText("Potensi banjir Cisanggarung", { exact: true })).toBeHidden();
  await expect(panel.getByText(/Gempa M4,8/)).toBeVisible();
});

test("US-02: gempa baru muncul sendiri dalam 5 detik", async ({ page, request }) => {
  await page.goto("/peta");
  await expect(page.getByText(/Gempa M4,8/).first()).toBeVisible();
  await expect(page.getByText("Siaran langsung terputus")).toBeHidden();
  await request.get(`${SERVER}/uji/gempa-baru`);
  await expect(page.getByText(/Gempa M5,1, 9.km timur Kabupaten Sukabumi/).first()).toBeVisible({
    timeout: 5000,
  });
});

test("US-03: beranda menunjukkan keadaan sekarang dengan waktu pemeriksaan", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Ada apa di Jawa Barat sekarang?",
  );
  const daftar = page.locator(".ringkasan");
  await expect(daftar.getByRole("link").first()).toContainText("Potensi banjir Cisanggarung");
  await expect(daftar.getByRole("link").first()).toContainText("Kemungkinan Bahaya");
  await expect(daftar).toContainText("Gempa M4,8");
  await expect(page.getByText(/Data langsung, diperiksa pukul \d\d\.\d\d WIB/)).toBeVisible();
  for (const tujuan of ["Kehidupan sehat", "Kota dan permukiman", "Penanganan perubahan iklim"])
    await expect(page.locator(".sdg")).toContainText(tujuan);
});

test("US-05: laporan BMKG dan USGS menjadi satu gempa, pembandingnya di rincian", async ({
  page,
}) => {
  await page.goto("/peta");
  await expect(page.locator(".daftar").getByText(/Gempa M4,[89]/)).toHaveCount(1);
  await page.goto(rincian(1));
  const baris = page.getByRole("table").locator("tbody tr");
  await expect(baris).toHaveCount(2);
  await expect(baris.nth(0)).toContainText("BMKG");
  await expect(baris.nth(1)).toContainText("USGS");
});

test("US-06: kelurahan terdampak urut dari yang terdekat dan berlabel estimasi", async ({
  page,
}) => {
  await page.goto(rincian(1));
  const daftar = page.locator(".kelurahan li");
  await expect(daftar).toHaveCount(3);
  await expect(daftar.nth(0)).toContainText("Sukatani");
  await expect(daftar.nth(2)).toContainText("Darangdan");
  await expect(page.getByText(/Ini estimasi, dihitung dari batas wilayahnya/)).toBeVisible();
  await expect(page.locator(".dirasakan")).toContainText("Subang, Karawang");
});

test("US-07: peringatan BMKG tampil dengan tingkat, masa berlaku, dan kalimat aslinya", async ({
  page,
}) => {
  await page.goto("/peta");
  await expect(page.locator(".datar-area")).toHaveCount(1);
  await page
    .getByRole("button", { name: /Hujan Lebat disertai Petir/ })
    .first()
    .click();
  await expect(page.locator(".ringkas")).toContainText("Waspada");
  await expect(page.locator(".ringkas")).toContainText("Berlaku sampai");
  await page.getByRole("link", { name: "Buka rincian" }).click();
  await expect(page.locator(".peringatan-resmi")).toContainText("ANDIR, ANTAPANI, dan COBLONG");
  await expect(page.locator(".peringatan-resmi")).toContainText("Sumber: BMKG");
});

test("US-32: mengikuti bahasa peramban, dan pilihan pengguna menang", async ({ browser }) => {
  const konteks = await browser.newContext({ locale: "en-US" });
  const page = await konteks.newPage();
  await page.goto("/peta");
  await expect(page).toHaveURL(/\/en\/peta$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(
    page.getByText("Flood risk on the Cisanggarung", { exact: true }).first(),
  ).toBeVisible();
  await page.getByRole("link", { name: /^ID/ }).click();
  await expect(page).toHaveURL(/3100\/peta$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "id");
  await page.reload();
  await expect(page).toHaveURL(/3100\/peta$/);
  await konteks.close();
});

test("tingkat yang baru mungkin disebut mungkin, dan angkanya menjelaskan kenapa", async ({
  page,
}) => {
  await page.goto("/peta");
  await page
    .locator(".daftar")
    .getByRole("button", { name: /Cisanggarung/ })
    .click();
  const isi = page.locator(".ringkas");
  await expect(isi).toContainText("Kemungkinan Bahaya");
  await expect(isi).toContainText("186,5 m³/dtk");
  await expect(isi).toContainText("193,3 m³/dtk");
  await expect(isi).toContainText("190,4 m³/dtk");
  await expect(isi.getByRole("button", { name: /Kuningan/ })).toBeVisible();
});

test("gempa jauh yang terasa sampai sini tampil, yang tidak terasa tidak", async ({ page }) => {
  await page.goto("/peta");
  await expect(page.getByText(/Gempa M6,8, 178.km tenggara Trenggalek/).first()).toBeVisible();
  await expect(page.getByText(/Kasonaweja/i)).toHaveCount(0);
});

test("garis waktu tidak pernah meluber dari panelnya", async ({ page }) => {
  await page.goto("/peta");
  await expect(page.locator(".waktu-batang").first()).toBeAttached();
  const wadah = await page.locator(".waktu-jalur").boundingBox();
  for (const b of await page.locator(".waktu-batang, .waktu-tanda").all()) {
    const k = await b.boundingBox();
    expect((k?.y ?? 0) + (k?.height ?? 0)).toBeLessThanOrEqual(
      (wadah?.y ?? 0) + (wadah?.height ?? 0) + 1,
    );
  }
});

test("server mati: data contoh ditandai, rincian menyebut kanal resmi", async ({
  page,
  request,
}) => {
  await request.get(`${SERVER}/uji/mati?ya=1`);
  await page.goto("/peta");
  await expect(page.getByText("Ini data contoh.")).toBeVisible();
  await page.goto(rincian(77));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Rinciannya belum bisa dimuat");
  await expect(page.getByRole("link", { name: "112" })).toBeVisible();
});

test("alamat yang tidak ada dijawab 404 dalam bahasanya", async ({ page }) => {
  const r = await page.goto("/en/tidak-ada");
  expect(r?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("This page does not exist");
});

test("tata letak peta utuh di laptop kecil, tablet, dan HP mendatar", async ({ page }) => {
  for (const [width, height] of [
    [1440, 900],
    [1024, 768],
    [900, 600],
    [844, 390],
    [360, 640],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto("/peta");
    await expect(page.locator(".daftar button").first()).toBeAttached();
    const jalur = page.locator(".waktu-jalur");
    if (await jalur.isVisible())
      expect((await jalur.boundingBox())?.width, `${width}x${height}`).toBeGreaterThan(200);
    for (const alat of [".saklar", ".tampilan-tombol", ".cari input"]) {
      const k = await page.locator(alat).first().boundingBox();
      expect(k, `${alat} ${width}x${height}`).not.toBeNull();
      expect((k?.x ?? 0) + (k?.width ?? 0), `${alat} ${width}x${height}`).toBeLessThanOrEqual(
        width,
      );
      expect((k?.y ?? 0) + (k?.height ?? 0), `${alat} ${width}x${height}`).toBeLessThanOrEqual(
        height,
      );
    }
  }
});
