import { layani, type Env } from "./pintu.js";

// Runtime Workers hanya menerima handler sebagai ekspor berkas masuk, jadi logikanya di pintu.ts.
export default { fetch: (permintaan: Request, env: Env) => layani(permintaan, env) };
