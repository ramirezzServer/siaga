import type { NextConfig } from "next";

const config: NextConfig = {
  reactStrictMode: true,
  // CLAUDE.md di akar repo sudah cukup; Next.js tidak perlu membuat AGENTS.md sendiri.
  agentRules: false,
  experimental: { agentUpgrade: false },
  poweredByHeader: false,
  // Aset relief tidak berubah isinya tanpa berganti nama; lihat scripts/bangun-relief.py.
  headers: () =>
    Promise.resolve([
      {
        source: "/relief/:berkas*",
        headers: [{ key: "Cache-Control", value: "public, max-age=604800" }],
      },
    ]),
};

export default config;
