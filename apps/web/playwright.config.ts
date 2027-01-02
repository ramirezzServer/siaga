import { defineConfig, devices } from "@playwright/test";

/**
 * User story rilis R1 (PRD) di peramban sungguhan, melawan server tiruan di e2e/server-uji.mjs.
 * Butuh `pnpm build` lebih dulu, dan port 8083 serta 8085 kosong (hentikan make core dan
 * make realtime). Ubin peta luar diblokir, jadi hasilnya tidak bergantung internet.
 */
const WEB = "http://localhost:13100";
/** Peta SVG: test isi dan alur tidak perlu menunggu relief digambar tanpa GPU. */
const tanpaWebgl = ["--disable-3d-apis", "--disable-gpu"];
/** Chrome yang sudah terpasang, di laptop maupun di runner GitHub; tidak perlu unduhan. */
const channel = "chrome";

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.e2e.ts",
  // Server tiruannya satu dan punya keadaan (kejadian baru, mati), jadi berurutan.
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env["CI"],
  retries: process.env["CI"] ? 1 : 0,
  reporter: process.env["CI"] ? [["github"], ["list"]] : "list",
  timeout: 45_000,
  use: {
    baseURL: WEB,
    locale: "id-ID",
    timezoneId: "America/New_York",
    reducedMotion: "reduce",
    trace: "retain-on-failure",
    channel,
  },
  projects: [
    {
      name: "lebar",
      testIgnore: ["**/relief.e2e.ts", "**/hp.e2e.ts"],
      use: { viewport: { width: 1280, height: 800 }, launchOptions: { args: tanpaWebgl } },
    },
    {
      name: "hp",
      testMatch: "**/hp.e2e.ts",
      use: {
        ...devices["Pixel 7"],
        channel,
        launchOptions: { args: tanpaWebgl },
      },
    },
    {
      name: "relief",
      testMatch: "**/relief.e2e.ts",
      use: {
        viewport: { width: 1000, height: 640 },
        launchOptions: {
          args: [
            "--use-angle=swiftshader",
            "--enable-unsafe-swiftshader",
            "--ignore-gpu-blocklist",
          ],
        },
      },
    },
  ],
  webServer: [
    {
      command: "node e2e/server-uji.mjs",
      url: "http://127.0.0.1:8085/",
      reuseExistingServer: false,
    },
    { command: "pnpm exec next start --port 13100", url: WEB, reuseExistingServer: false },
  ],
});
