import "./kit.css";

import type { Metadata } from "next";

import { Kit } from "./kit";

export const metadata: Metadata = { title: "Kit desain", robots: { index: false } };

export default function Halaman() {
  return <Kit />;
}
