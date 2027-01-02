import AxeBuilder from "@axe-core/playwright";

import { expect, test } from "./bantu";

test("lembar bawah terbuka dengan ketukan dan pencarian memeriksa kelurahan", async ({ page }) => {
  await page.goto("/peta");
  const gagang = page.locator(".gagang");
  await expect(gagang).toContainText("kejadian berlangsung");
  await gagang.click();
  await expect(gagang).toHaveAttribute("aria-expanded", "true");
  await page.getByRole("combobox", { name: /Cari/ }).fill("dago");
  await page.getByRole("option", { name: /^Dago/ }).first().click();
  await expect(page.locator(".lokasi")).toContainText("Coblong, Kota Bandung");
  await expect(page.locator(".lokasi")).toContainText("Di dalam wilayah peringatan hujan");
});

test("isi halaman tidak lebih lebar dari layar", async ({ page }) => {
  for (const jalur of ["/", "/peta", "/tentang", "/en", "/kejadian/gempa-cianjur-2022"]) {
    await page.goto(jalur);
    const lebih = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(lebih, jalur).toBeLessThanOrEqual(0);
  }
});

test("tidak ada pelanggaran WCAG 2.2 AA", async ({ page }) => {
  for (const jalur of ["/", "/peta", "/tentang", "/en/peta", "/kejadian/gempa-cianjur-2022"]) {
    await page.goto(jalur);
    await expect(page.getByRole("heading", { level: 1 })).toBeAttached();
    await page.waitForTimeout(1500);
    const hasil = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
      // Penanda yang berdekatan di peta boleh kecil: semuanya juga ada di daftar.
      .exclude(".lapisan-penanda")
      .analyze();
    expect(
      hasil.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
      jalur,
    ).toEqual([]);
  }
});
