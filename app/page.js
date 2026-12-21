import { access } from '../lib/auth';
import { canSave, master, previous, riwayat } from '../lib/data';
import Login from './login';
import Scanner from './scanner';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const a = await access();
  if (a === 'setup') return <><h1>Password belum diatur</h1><p>Tambahkan environment variable APP_PASSWORD di Vercel (Settings, Environment Variables), lalu deploy ulang.</p></>;
  if (a === 'login') return <Login />;
  const [m, prev, rw] = await Promise.all([master(), previous(), riwayat()]);
  if (!m) return <><h1>Master data belum diatur</h1><p>Tambahkan environment variable MASTER_DATA di Vercel (isinya dari file data/master_env.txt yang dibuat update_master.ps1), lalu deploy ulang.</p></>;
  return <Scanner master={m} canSave={canSave} canUndo={!!prev} riwayat={rw} />;
}
