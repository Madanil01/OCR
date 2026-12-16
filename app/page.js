import { access } from '../lib/auth';
import master from '../data/master.json';
import Login from './login';
import Scanner from './scanner';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const a = await access();
  if (a === 'setup') return <><h1>Password belum diatur</h1><p>Tambahkan environment variable APP_PASSWORD di Vercel (Settings, Environment Variables), lalu deploy ulang.</p></>;
  if (a === 'login') return <Login />;
  return <Scanner master={master} />;
}
