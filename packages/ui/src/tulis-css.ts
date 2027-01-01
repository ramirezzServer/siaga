import { copyFileSync, writeFileSync } from "node:fs";

import { buatCss } from "./css.js";

const tujuan = (nama: string) => new URL(nama, import.meta.url);

writeFileSync(tujuan("./token.css"), buatCss());
copyFileSync(tujuan("../src/komponen.css"), tujuan("./komponen.css"));
