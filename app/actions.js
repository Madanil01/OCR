'use server';
import { redirect } from 'next/navigation';
import { signIn } from '../lib/auth';

export async function login(_, form) {
  if (await signIn(String(form.get('password') || ''))) redirect('/');
  await new Promise(r => setTimeout(r, 800)); // memperlambat tebak-tebakan password
  return 'Password salah, coba lagi.';
}
