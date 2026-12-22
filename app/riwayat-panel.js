'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { uang } from '../lib/master';
import { readBook } from '../lib/masterfile';
import { bacaRiwayat, keyOf, rentang } from '../lib/riwayat';
import { hapusTagihan, imporRiwayat } from './actions';

const cocok = (x, q) => `${x.no} ${x.ket} ${x.toko} ${x.dept}`.toUpperCase().includes(q);

export default function RiwayatPanel({ riwayat, canSave, busy }) {
  const router = useRouter(), [cek, setCek] = useState(null), [msg, setMsg] = useState(null), [wait, setWait] = useState(false), [cari, setCari] = useState(''), [sure, setSure] = useState('');
  const say = (t, bad) => setMsg({ t, bad }), q = cari.trim().toUpperCase(), off = wait || busy;
  const hasil = q.length > 1 ? riwayat.filter(x => q.split(/\s+/).every(w => cocok(x, w))).sort((a, b) => (b.tgl || '').localeCompare(a.tgl || '')) : [];

  async function pilih(f) {
    if (!f) return; setMsg(null); setCek(null);
    if (!/\.(xlsx|xlsm|xls)$/i.test(f.name)) return say('File harus Excel (.xlsx).', true);
    if (f.size > 20e6) return say('File terlalu besar, paling besar 20 MB.', true);
    setWait(true);
    try {
      const r = bacaRiwayat(readBook(await import('xlsx'), await f.arrayBuffer())), ada = new Set(riwayat.map(keyOf));
      if (!r.data.length) say('Tidak ada tagihan yang dikenali. Pakai file UPLOAD SHOWROOM yang punya sheet FIX.', true);
      else setCek({ ...r, nama: f.name, baru: r.data.filter(x => !ada.has(keyOf(x))) });
    } catch (e) { say('File tidak bisa dibaca: ' + e.message, true); }
    setWait(false);
  }
  async function kirim(fn, ok) {
    setWait(true); setMsg(null);
    try { const e = await fn(); if (e) say(e, true); else { setCek(null); say(ok); router.refresh(); } } catch { say('Gagal menyimpan, cek koneksi lalu coba lagi.', true); }
    setWait(false); setSure('');
  }
  async function unduh() {
    const X = await import('xlsx'), wb = X.utils.book_new();
    const a = [['Dept Code', 'Showroom', 'Jenis', 'Angsuran', 'Periode dari', 'Periode sampai', 'Mata uang', 'DPP', 'No invoice', 'Tanggal invoice', 'Deskripsi'], ...[...riwayat].sort((x, y) => x.dept.localeCompare(y.dept) || x.jenis.localeCompare(y.jenis) || (y.sampai || y.tgl).localeCompare(x.sampai || x.tgl)).map(x => [x.dept, x.toko, x.jenis, x.ke ? `${x.ke} dari ${x.kali}` : '', x.dari, x.sampai, x.uang || 'IDR', { t: 'n', v: x.dpp, z: x.dpp % 1 ? '#,##0.00' : '#,##0' }, x.no, x.tgl, x.ket])];
    const ws = X.utils.aoa_to_sheet(a); ws['!cols'] = [10, 42, 18, 12, 13, 14, 10, 15, 32, 15, 70].map(wch => ({ wch })); ws['!autofilter'] = { ref: ws['!ref'] };
    X.utils.book_append_sheet(wb, ws, 'Database tagihan'); X.writeFile(wb, 'database_tagihan.xlsx');
  }

  return <details className="card mst" id="rwt"><summary><b>Database tagihan</b> <span>{riwayat.length ? `${riwayat.length} tagihan tercatat` : 'masih kosong'}</span></summary>
    <p>Dipakai untuk mengecek tagihan dobel dan melihat periode terakhir tiap toko. Invoice tercatat otomatis setelah Excel diunduh.</p>
    <div className="ba">
      <label className={'btn' + (off || !canSave ? ' off' : '')}>Upload tagihan lama<input id="rwf" type="file" accept=".xlsx,.xlsm,.xls" disabled={off || !canSave} onChange={e => { const f = e.target.files[0]; e.target.value = ''; pilih(f); }} /></label>
      {riwayat.length > 0 && <button className="btn alt" onClick={unduh} disabled={off}>Unduh database</button>}
    </div>
    {!canSave && <div className="msg warn">Database belum aktif karena penyimpanan (Blob) belum terhubung di Vercel. Tagihan dobel hanya dicek di daftar yang sedang dibuka.</div>}
    {wait && <div className="msg" role="status">Memproses…</div>}
    {msg && <div className={'msg' + (msg.bad ? ' bad' : ' ok')} role="status">{msg.t}</div>}
    {cek && <div className="cek" role="status"><h2>{cek.nama}</h2>
      <p>{cek.data.length} tagihan terbaca, {cek.baru.length} belum ada di database. Data yang sudah tercatat tidak diubah.</p>
      {cek.dobel.length > 0 && <details open><summary className="warn">Tercatat dua kali di file ini: {cek.dobel.length}</summary><ul>{cek.dobel.map(t => <li key={t}>{t}</li>)}</ul></details>}
      {cek.asing.length > 0 && <details><summary className="warn">Toko tidak dikenali: {cek.asing.length}</summary><p>Tetap disimpan, tetapi hanya dicek dari nomor invoice.</p><ul>{cek.asing.map(t => <li key={t}>{t}</li>)}</ul></details>}
      <div className="ba">{cek.baru.length > 0 && <button id="rws" disabled={off} onClick={() => kirim(() => imporRiwayat(cek.baru), `${cek.baru.length} tagihan masuk ke database.`)}>Simpan {cek.baru.length} tagihan</button>}<button className="t" disabled={off} onClick={() => setCek(null)}>Batal</button></div>
    </div>}
    {riwayat.length > 0 && <label className="cari">Cari toko, nomor invoice, atau deskripsi<input value={cari} onChange={e => setCari(e.target.value)} placeholder="Contoh: kota wisata rent" /></label>}
    {q.length > 1 && <p>{hasil.length ? `${hasil.length} tagihan${hasil.length > 30 ? ', ditampilkan 30 terbaru' : ''}` : 'Tidak ditemukan'}</p>}
    {hasil.length > 0 && <ul className="rw">{hasil.slice(0, 30).map(x => { const k = keyOf(x); return <li key={k}><div><b>{x.ket}</b><br />{x.no}, tanggal {x.tgl || 'kosong'}, DPP {uang(x.dpp, x.uang)}{x.dari ? `, periode ${rentang(x.dari, x.sampai)}` : ''}<br />{x.dept ? `${x.dept} ${x.toko}` : 'Toko tidak dikenali'}</div>{canSave && <button className="t del" disabled={off} onClick={() => sure === k ? kirim(() => hapusTagihan(k), 'Tagihan dihapus dari database.') : setSure(k)}>{sure === k ? 'Klik lagi' : 'Hapus'}</button>}</li>; })}</ul>}
  </details>;
}
