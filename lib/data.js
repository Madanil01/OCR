import 'server-only';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { get, put } from '@vercel/blob';

// Master data berisi nama vendor, jadi tidak boleh ikut ke repo GitHub.
// Di Vercel: Blob privat (hasil upload dari aplikasi), atau environment variable MASTER_DATA (gzip + base64) selama belum ada yang upload.
// Di komputer sendiri: data/master.json. Versi sebelum perubahan terakhir disimpan di master-prev.json.
const blob = !!(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
const file = name => join(/* turbopackIgnore: true */ process.cwd(), 'data', name);
export const canSave = blob || !process.env.VERCEL;

async function load(name) {
  if (blob) {
    const r = await get(name, { access: 'private', useCache: false });
    return r?.statusCode === 200 ? JSON.parse(await new Response(r.stream).text()) : null;
  }
  return !process.env.VERCEL && existsSync(file(name)) ? JSON.parse(readFileSync(file(name), 'utf8')) : null;
}
async function store(name, m) {
  const s = JSON.stringify(m);
  if (blob) await put(name, s, { access: 'private', allowOverwrite: true, addRandomSuffix: false, contentType: 'application/json' }); else writeFileSync(file(name), s);
}
const env = () => process.env.MASTER_DATA ? JSON.parse(gunzipSync(Buffer.from(process.env.MASTER_DATA.trim(), 'base64')).toString('utf8')) : null;

// Error penyimpanan sengaja tidak ditutupi dengan data env, supaya tidak ada yang bekerja dengan master lama tanpa sadar
export const master = async () => await load('master.json') || env();
export const previous = () => load('master-prev.json');

// base = versi yang dilihat pengguna saat upload. Bila sudah diubah orang lain, penyimpanan ditolak.
export async function save(next, base) {
  const now = await master();
  if (now && (now.versi || '') !== (base || '')) return 'Master data baru saja diubah orang lain. Muat ulang halaman, lalu unduh format terbaru dan ulangi.';
  if (now) await store('master-prev.json', now);
  const t = new Date(), m = { ...next, S: now?.S || next.S || {}, versi: t.toISOString(), tgl: new Date(t.getTime() + 7 * 36e5).toISOString().slice(0, 10) };
  await store('master.json', m);
  return '';
}
