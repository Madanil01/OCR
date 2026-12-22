'use server';
import { redirect } from 'next/navigation';
import { access, signIn } from '../lib/auth';
import { canSave, previous, save, ubahRiwayat } from '../lib/data';
import { invalid } from '../lib/masterfile';
import { invalidRiwayat, keyOf } from '../lib/riwayat';

export async function login(_, form) {
  if (await signIn(String(form.get('password') || ''))) redirect('/');
  await new Promise(r => setTimeout(r, 800)); // memperlambat tebak-tebakan password
  return 'Password salah, coba lagi.';
}

// Keduanya mengembalikan pesan kesalahan, atau '' bila berhasil
async function write(m, versi) {
  if (await access() !== 'ok') return 'Sesi habis, muat ulang halaman lalu masuk lagi.';
  if (!canSave) return 'Penyimpanan belum dibuat di Vercel.';
  const bad = invalid(m); if (bad) return `Data ${bad} tidak valid, tidak ada yang disimpan.`;
  try { return await save({ V: m.V, DP: m.DP, BR: m.BR, C: m.C, T: m.T, SR: m.SR, S: m.S }, versi); } catch (e) { console.error('Master gagal disimpan:', e); return 'Penyimpanan sedang bermasalah, coba lagi sebentar lagi.'; }
}
export async function saveMaster(m, versi) { return write(m, versi); }
export async function undoMaster(versi) {
  if (await access() !== 'ok') return 'Sesi habis, muat ulang halaman lalu masuk lagi.';
  const p = await previous(); return p ? write(p, versi) : 'Tidak ada versi sebelumnya.';
}

/* ---------- database tagihan ---------- */
async function tulis(list, fn) {
  if (await access() !== 'ok') return 'Sesi habis, muat ulang halaman lalu masuk lagi.';
  if (!canSave) return 'Penyimpanan belum dibuat di Vercel.';
  if (list && invalidRiwayat(list)) return 'Data tagihan tidak valid, tidak ada yang disimpan.';
  try { await ubahRiwayat(fn); return ''; } catch (e) { console.error('Database tagihan gagal disimpan:', e); return 'Penyimpanan sedang bermasalah, coba lagi sebentar lagi.'; }
}
const rapi = x => ({ no: x.no, dept: x.dept, toko: x.toko, jenis: x.jenis, dari: x.dari, sampai: x.sampai, ke: x.ke, kali: x.kali, dpp: x.dpp, uang: x.uang || 'IDR', tgl: x.tgl, ket: x.ket, src: x.src });
// Dari kartu yang diunduh: mengganti catatan kartu yang sama, supaya koreksi lalu unduh ulang tidak menjadi dobel
export async function catatTagihan(list) {
  return tulis(list, old => { const src = new Set(list.map(x => x.src)), k = new Set(list.map(keyOf)); return [...old.filter(x => !(x.src && src.has(x.src)) && !k.has(keyOf(x))), ...list.map(rapi)]; });
}
// Dari Excel lama: hanya menambah yang belum ada
export async function imporRiwayat(list) {
  return tulis(list, old => { const k = new Set(old.map(keyOf)); return [...old, ...list.filter(x => !k.has(keyOf(x))).map(rapi)]; });
}
export async function hapusTagihan(key) { return tulis(null, old => old.filter(x => keyOf(x) !== key)); }
