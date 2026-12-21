'use server';
import { redirect } from 'next/navigation';
import { access, signIn } from '../lib/auth';
import { canSave, previous, save } from '../lib/data';
import { invalid } from '../lib/masterfile';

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
