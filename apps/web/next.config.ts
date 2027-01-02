import type { NextConfig } from "next";

const config: NextConfig = {
  reactStrictMode: true,
  // CLAUDE.md di akar repo sudah cukup; Next.js tidak perlu membuat AGENTS.md sendiri.
  agentRules: false,
  // Peramban hanya bicara ke asal yang sama; core-api tidak perlu dibuka ke semua situs.
  rewrites: () =>
    Promise.resolve([
      {
        source: "/api/siaga/:jalur*",
        destination: `${process.env["CORE_API_URL"] ?? "http://127.0.0.1:8083"}/:jalur*`,
      },
    ]),
  experimental: { agentUpgrade: false },
  poweredByHeader: false,
  // Aset relief tidak berubah isinya tanpa berganti nama; lihat scripts/bangun-relief.py.
  headers: () =>
    Promise.resolve([
      {
        source: "/:jalur*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        ],
      },
      {
        source: "/relief/:berkas*",
        headers: [{ key: "Cache-Control", value: "public, max-age=604800" }],
      },
    ]),
};

export default config;
