import 'server-only';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

// Master data berisi nama vendor, jadi tidak boleh ikut ke repo GitHub.
// Di komputer sendiri dibaca dari data/master.json, di Vercel dari environment variable MASTER_DATA (gzip + base64).
let cache;
export function master() {
  if (cache) return cache;
  try {
    const f = join(/* turbopackIgnore: true */ process.cwd(), 'data', 'master.json');
    if (process.env.MASTER_DATA) cache = JSON.parse(gunzipSync(Buffer.from(process.env.MASTER_DATA.trim(), 'base64')).toString('utf8'));
    else if (existsSync(f)) cache = JSON.parse(readFileSync(f, 'utf8'));
  } catch (e) { console.error('Master data tidak bisa dibaca:', e.message); }
  return cache || null;
}
