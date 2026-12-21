'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { diff, readBook, readSheets, toSheets } from '../lib/masterfile';
import { saveMaster, undoMaster } from './actions';

const MAX = 30;
const Daftar = ({ judul, isi, cls }) => isi.length > 0 && <details open={isi.length <= 10}><summary className={cls}>{judul}: {isi.length}</summary><ul>{isi.slice(0, MAX).map((t, i) => <li key={i}>{t}</li>)}{isi.length > MAX && <li>dan {isi.length - MAX} lainnya</li>}</ul></details>;

export default function MasterPanel({ master, canSave, canUndo, busy }) {
  const router = useRouter(), [cek, setCek] = useState(null), [msg, setMsg] = useState(null), [wait, setWait] = useState(false), [sure, setSure] = useState(false);
  const say = (t, bad) => setMsg({ t, bad });

  async function unduh() {
    try {
      const X = await import('xlsx'), wb = X.utils.book_new();
      for (const [n, a] of toSheets(master)) {
        const ws = X.utils.aoa_to_sheet(a), w = Math.max(...a.map(r => r.length)), info = n === 'Petunjuk';
        ws['!cols'] = Array.from({ length: w }, (_, c) => ({ wch: info ? [16, 30, 90][c] : Math.min(60, Math.max(10, ...a.map(r => String(r[c] ?? '').length + 2))) }));
        if (!info) ws['!autofilter'] = { ref: ws['!ref'] };
        X.utils.book_append_sheet(wb, ws, n);
      }
      X.writeFile(wb, `master_data_scan_invoice_${master.tgl || 'format'}.xlsx`);
    } catch (e) { say('Format gagal dibuat: ' + e.message, true); }
  }
  async function pilih(f) {
    if (!f) return; setMsg(null); setCek(null); setSure(false);
    if (!/\.(xlsx|xlsm|xls)$/i.test(f.name)) return say('File harus Excel (.xlsx).', true);
    if (f.size > 10e6) return say('File terlalu besar, paling besar 10 MB.', true);
    setWait(true);
    try {
      const r = readSheets(readBook(await import('xlsx'), await f.arrayBuffer()), master), d = r.salah.length ? [] : diff(master, r.m, r.ganti);
      setCek({ ...r, nama: f.name, d: d.filter(x => x.tambah.length + x.ubah.length + x.hapus.length), banyak: d.filter(x => x.hapus.length > 5 && x.hapus.length > x.lama * .1) });
    } catch (e) { say('File tidak bisa dibaca: ' + e.message, true); }
    setWait(false);
  }
  async function kirim(fn, ok) {
    setWait(true); setMsg(null);
    try { const e = await fn(); if (e) say(e, true); else { setCek(null); say(ok); router.refresh(); } } catch { say('Gagal menyimpan, cek koneksi lalu coba lagi.', true); }
    setWait(false); setSure(false);
  }

  const off = wait || busy;
  return <details className="card mst"><summary><b>Master data</b> <span>{master.V.length} vendor, {Object.keys(master.SR || {}).length} toko, {master.DP.length} dept{master.tgl ? `, per ${master.tgl}` : ''}</span></summary>
    <ol>
      <li>Unduh format. Isinya data yang sedang dipakai, lengkap dengan sheet Petunjuk.</li>
      <li>Ubah di Excel tanpa mengganti judul kolom. File asli Master Contact, DEPT CODE, COA ODOO, dan Master pembagian brand juga bisa langsung diupload.</li>
      <li>Upload, cek ringkasannya, lalu simpan. Perubahan berlaku untuk semua pengguna.</li>
    </ol>
    <div className="ba">
      <button onClick={unduh} disabled={off}>Unduh format</button>
      <label className={'btn alt' + (off || !canSave ? ' off' : '')}>Upload master<input id="mst" type="file" accept=".xlsx,.xlsm,.xls" disabled={off || !canSave} onChange={e => { const f = e.target.files[0]; e.target.value = ''; pilih(f); }} /></label>
      {canUndo && !cek && <button className="t" disabled={off} onClick={() => sure ? kirim(() => undoMaster(master.versi), 'Master data dikembalikan ke versi sebelumnya.') : setSure(true)}>{sure ? 'Klik lagi untuk mengembalikan' : 'Kembalikan versi sebelumnya'}</button>}
    </div>
    {!canSave && <div className="msg warn">Upload belum aktif karena penyimpanan belum dibuat. Di Vercel buka Storage, buat Blob dengan akses Private, hubungkan ke project ini, lalu deploy ulang.</div>}
    {wait && <div className="msg" role="status">Memproses…</div>}
    {msg && <div className={'msg' + (msg.bad ? ' bad' : ' ok')} role="status">{msg.t}</div>}
    {cek && <div className="cek" role="status">
      <h2>{cek.nama}</h2>
      {cek.salah.length > 0 ? <><p className="bad">Belum bisa disimpan. Perbaiki di Excel, lalu upload lagi. Data yang dipakai tidak berubah.</p><Daftar judul="Kesalahan" isi={cek.salah} cls="bad" /></>
        : cek.d.length === 0 ? <p>Isi file sama dengan data yang sedang dipakai, tidak ada yang perlu disimpan.</p>
          : cek.d.map(x => <section key={x.k}><h3>{x.nama} <span>{x.lama} menjadi {x.jumlah} baris</span></h3><Daftar judul="Ditambah" isi={x.tambah} cls="ok" /><Daftar judul="Diubah" isi={x.ubah} cls="warn" /><Daftar judul="Dihapus" isi={x.hapus} cls="bad" /></section>)}
      <Daftar judul="Perlu dicek" isi={cek.ingat} cls="warn" />
      {cek.lewat.length > 0 && <p>Sheet yang dilewati karena bukan master data: {cek.lewat.join(', ')}</p>}
      {cek.banyak.length > 0 && <p className="bad">Banyak data akan terhapus: {cek.banyak.map(x => `${x.hapus.length} ${x.nama}`).join(', ')}. Pastikan file berisi data lengkap, bukan hanya baris yang baru.</p>}
      <div className="ba">
        {!cek.salah.length && cek.d.length > 0 && <button id="simpan" disabled={off} onClick={() => cek.banyak.length && !sure ? setSure(true) : kirim(() => saveMaster(cek.m, master.versi), 'Master data tersimpan dan sudah dipakai.')}>{sure ? 'Klik lagi untuk tetap simpan' : 'Simpan perubahan'}</button>}
        <button className="t" disabled={off} onClick={() => { setCek(null); setSure(false); }}>Batal</button>
      </div>
    </div>}
  </details>;
}
