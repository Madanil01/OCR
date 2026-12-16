import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';

const pass = process.env.APP_PASSWORD || '';
const token = () => createHmac('sha256', pass).update('scan-invoice').digest('hex');
const same = (a, b) => { const h = s => createHmac('sha256', 'cmp').update(String(s)).digest(); return timingSafeEqual(h(a), h(b)); };

// 'ok' boleh masuk, 'login' minta password, 'setup' password belum diatur di Vercel
export async function access() {
  if (!pass) return process.env.VERCEL ? 'setup' : 'ok'; // di komputer sendiri boleh tanpa password
  return same((await cookies()).get('masuk')?.value || '', token()) ? 'ok' : 'login';
}
export async function signIn(p) {
  if (!pass || !same(p, pass)) return false;
  (await cookies()).set('masuk', token(), { httpOnly: true, sameSite: 'lax', secure: !!process.env.VERCEL, maxAge: 30 * 86400, path: '/' });
  return true;
}
