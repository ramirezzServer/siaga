import { expect, SERVER, test } from "./bantu";

/** Tanpa GPU relief digambar pelan; cukup dipastikan hidup, bukan kecepatannya. */
test("relief 3D hidup, atribusinya terlihat, dan kamera terbang ke kejadian", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/peta");
  await expect(page.locator(".panggung[data-siap=true]")).toBeAttached({ timeout: 60_000 });
  await expect(page.locator(".atribusi-lebar")).toContainText("Sentinel-2 cloudless");
  await expect(page.locator(".atribusi-lebar")).toContainText("OpenStreetMap");
  await page
    .locator(".daftar")
    .getByRole("button", { name: /Cisanggarung/ })
    .click();
  await expect(page.locator(".jangkar[data-lapis=atas] .penanda")).toBeVisible();
  await expect(page.locator(".peta-datar")).toHaveCount(0);
});

test("seretan tidak putus saat data berubah di tengahnya", async ({ page, request }) => {
  test.setTimeout(120_000);
  await page.goto("/peta");
  await expect(page.locator(".panggung[data-siap=true]")).toBeAttached({ timeout: 60_000 });
  const penandaPeta = page.locator(".penanda[aria-label*='Hujan Lebat disertai Petir']");
  await expect(penandaPeta).toBeVisible();
  await page.waitForTimeout(4000);
  const awal = await penandaPeta.boundingBox();
  await page.mouse.move(700, 470);
  await page.mouse.down();
  await page.mouse.move(680, 470);
  await request.get(`${SERVER}/uji/gempa-baru`);
  await expect(page.getByText(/Gempa M5,1/).first()).toBeAttached();
  for (let i = 1; i <= 8; i++) {
    await page.mouse.move(680 - i * 15, 470);
    await page.waitForTimeout(60);
  }
  await page.mouse.up();
  await page.waitForTimeout(3000);
  const akhir = await penandaPeta.boundingBox();
  await request.get(`${SERVER}/uji/ulang`);
  expect((awal?.x ?? 0) - (akhir?.x ?? 0)).toBeGreaterThan(80);
});
