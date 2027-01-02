import { test as dasar } from "@playwright/test";

export const SERVER = "http://127.0.0.1:8083";

/** Hanya asal sendiri dan siaran tiruan yang boleh dihubungi. */
export const test = dasar.extend({
  page: async ({ page }, pakai) => {
    await page.route(
      (u) => u.hostname !== "localhost" && u.hostname !== "127.0.0.1",
      (r) => r.abort(),
    );
    const galat: string[] = [];
    page.on("pageerror", (e) => galat.push(e.message));
    await pakai(page);
    dasar.expect(galat, "galat JavaScript di halaman").toEqual([]);
  },
});

export const { expect } = test;
