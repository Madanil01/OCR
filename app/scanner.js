'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { M, PPH, PPN, brand, even, issues, num, pattern, prepare, r2, rp, setMaster, sheets, split, vendorId, vendors } from '../lib/master';
import { ocr, store, toCanvas } from '../lib/ocr';
import { parseInvoice } from '../lib/parse';

const jpeg = (c, q) => new Promise(r => c.toBlob(r, 'image/jpeg', q));

export default function Scanner({ master }) {
  setMaster(master);
  const [rows, setRows] = useState([]), [job, setJob] = useState(null), [msg, setMsg] = useState(''), [zoom, setZoom] = useState(null), [sure, setSure] = useState(false);
  const dlg = useRef(null), busy = !!job;

  useEffect(() => { store(s => s.getAll(), 'readonly').then(x => x?.length && setRows(r => r.length ? r : x.filter(y => y.data?.brand))); }, []);
  useEffect(() => { if (zoom) dlg.current.showModal(); }, [zoom]);

  const checks = rows.map(r => issues(r.data, rows)), nb = checks.filter(c => c.bad.length).length, total = rows.reduce((a, r) => a + num(r.data.total), 0);

  function change(id, patch) {
    setRows(rs => rs.map(r => {
      if (r.id !== id) return r;
      const n = { ...r, data: { ...r.data, ...patch, ragu: (r.data.ragu || []).filter(x => !(x[0] in patch)) } }; // peringatan hilang setelah field-nya dikoreksi
      store(s => s.put(n)); return n;
    }));
  }
  const remove = id => { setRows(rs => rs.filter(r => r.id !== id)); store(s => s.delete(id)); };

  async function scan(src, turn, label) {
    const c = await toCanvas(src, turn);
    const lines = await ocr(await createImageBitmap(c), p => setJob({ label, p }));
    if (lines.length < 5) throw new Error('teks tidak terbaca, coba foto lebih dekat dan terang');
    return { data: prepare(parseInvoice(lines)), img: await jpeg(c, .8) };
  }
  async function read(files) {
    files = [...files].filter(f => f.type.startsWith('image/')); if (busy || !files.length) return;
    const fail = []; setMsg('');
    for (let i = 0; i < files.length; i++) {
      const label = files.length > 1 ? `Membaca ${i + 1} dari ${files.length}` : 'Membaca invoice'; setJob({ label, p: 0 });
      try { const r = { id: Date.now() + '-' + i, ...await scan(files[i], 0, label) }; store(s => s.put(r)); setRows(x => [...x, r]); }
      catch (e) { fail.push(`${files[i].name} (${e.message})`); }
    }
    setJob(null); setMsg(fail.length ? 'Gagal dibaca: ' + fail.join(', ') : 'Selesai. Cocokkan dengan dokumen asli sebelum diunduh.');
  }
  async function turn(r) {
    setJob({ label: 'Memutar dan membaca ulang', p: 0 }); setMsg('');
    try { const n = { id: r.id, ...await scan(r.img, 1, 'Memutar dan membaca ulang') }; store(s => s.put(n)); setRows(x => x.map(y => y.id === r.id ? n : y)); }
    catch (e) { setMsg('Gagal dibaca: ' + e.message); }
    setJob(null);
  }
  async function download() {
    try {
      const X = await import('xlsx'), wb = X.utils.book_new(), t = new Date(), p = n => String(n).padStart(2, '0');
      for (const [name, a] of sheets(rows)) {
        const ws = X.utils.aoa_to_sheet(a);
        ws['!cols'] = a[0].map((_, c) => ({ wch: Math.min(45, Math.max(8, ...a.map(x => x[c] == null ? 0 : x[c].z ? 11 : String(x[c]).length + 1))) }));
        X.utils.book_append_sheet(wb, ws, name);
      }
      X.writeFile(wb, `upload_invoice_${t.getFullYear()}${p(t.getMonth() + 1)}${p(t.getDate())}_${p(t.getHours())}${p(t.getMinutes())}.xlsx`);
    } catch (e) { setMsg('Excel gagal dibuat: ' + e.message); }
  }
  function clear() {
    if (!sure) { setSure(true); setTimeout(() => setSure(false), 4000); return; }
    setSure(false); setRows([]); setMsg(''); store(s => s.clear());
  }

  return <>
    <h1>Scan invoice non-PO</h1>
    <p>Foto invoice, cek hasil bacanya, lalu unduh Excel untuk Odoo. Foto diproses di perangkat ini dan tidak dikirim ke mana pun.</p>
    <div className="pick" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); read(e.dataTransfer.files); }}>
      <label className={'btn' + (busy ? ' off' : '')}>Foto invoice<input id="cam" type="file" accept="image/*" capture="environment" disabled={busy} onChange={e => { const f = [...e.target.files]; e.target.value = ''; read(f); }} /></label>
      <label className={'btn alt' + (busy ? ' off' : '')}>Pilih dari galeri<input id="gal" type="file" accept="image/*" multiple disabled={busy} onChange={e => { const f = [...e.target.files]; e.target.value = ''; read(f); }} /></label>
      <span>Satu foto untuk satu invoice. Posisi tegak, seluruh kertas masuk, hindari bayangan.</span>
    </div>
    {job && <div className="job" role="status">{job.label}{job.p ? ` ${Math.round(job.p * 100)}%` : ', menyiapkan…'}<progress value={job.p || undefined} max="1" /></div>}
    {msg && <div className="msg" role="status">{msg}</div>}
    <datalist id="vendor">{vendors.map(v => <option key={v[1]} value={v[0]} />)}</datalist>
    {rows.length > 0 && <div className="bar">
      <b>{rows.length} invoice, total Rp {rp(r2(total))}{nb ? ` · ${nb} belum lengkap` : ''}</b>
      <button className="t del" onClick={clear} disabled={busy}>{sure ? 'Klik lagi untuk hapus' : 'Hapus semua'}</button>
      <button id="dl" onClick={download} disabled={busy || nb > 0}>Unduh Excel</button>
    </div>}
    {rows.map((r, i) => <Card key={r.id} r={r} check={checks[i]} busy={busy} set={p => change(r.id, p)} onZoom={setZoom} onTurn={() => turn(r)} onRemove={() => remove(r.id)} />)}
    <dialog ref={dlg} onClick={() => dlg.current.close()} onClose={() => setZoom(null)}>{zoom && <img src={zoom} alt="Invoice ukuran besar" />}</dialog>
  </>;
}

function Card({ r, check: { bad, warn }, set, busy, onZoom, onTurn, onRemove }) {
  const d = r.data, [src, setSrc] = useState('');
  useEffect(() => { const u = URL.createObjectURL(r.img); setSrc(u); return () => URL.revokeObjectURL(u); }, [r.img]);
  const depts = useMemo(() => M.DP.map(x => <option key={x[0]} value={x[0]}>{x[1]} {x[2]}{x[3] ? ' (tutup)' : ''}</option>), []);
  const inp = (k, label, props = {}) => <label>{label}<input value={d[k] ?? ''} onChange={e => set({ [k]: e.target.value })} {...props} /></label>;
  const nom = (k, label) => inp(k, label, { type: 'number', step: 'any', inputMode: 'decimal', className: 'n' });
  const sel = (k, label, opts) => <label>{label}<select value={d[k] ?? ''} onChange={e => set(k === 'dept' ? { dept: e.target.value, ...(pattern(e.target.value) ? { brand: pattern(e.target.value) } : {}) } : { [k]: e.target.value })}><option value="">(kosong)</option>{opts}</select></label>;
  const am = split(d), pat = pattern(d.dept), list = [...bad, ...warn];
  return <article className="card">
    <div className="pic">
      <button className="im" title="Perbesar" onClick={() => onZoom(src)}>{src && <img src={src} alt={'Invoice ' + d.no} />}</button>
      <button className="t" onClick={onTurn} disabled={busy}>Putar 90° dan baca ulang</button>
    </div>
    <div className="grid">
      <div className={'st w ' + (bad.length ? 'bad' : warn.length ? 'warn' : 'ok')}>{bad.length ? 'Belum bisa diekspor' : warn.length ? 'Perlu dicek' : 'Hitungan cocok'}{list.length > 0 && <ul>{list.map(t => <li key={t}>{t}</li>)}</ul>}</div>
      {inp('no', 'No invoice', { autoCapitalize: 'characters' })}
      {inp('tgl', 'Tanggal', { type: 'date' })}
      {inp('due', 'Jatuh tempo', { type: 'date' })}
      <label>ID vendor<input value={vendorId(d.supplier) ?? ''} readOnly tabIndex={-1} /></label>
      {inp('supplier', 'Supplier (nama kontak Odoo)', { list: 'vendor' })}
      {inp('customer', 'Customer')}
      {nom('dpp', 'DPP')}{nom('ppn', 'PPN')}{nom('meterai', 'Meterai')}{nom('total', 'Total')}
      {sel('akun', 'Akun biaya', M.C.map(c => <option key={c[0]} value={c[0]}>{c.join(' ')}</option>))}
      {inp('toko', 'Nama showroom')}
      {sel('dept', 'Dept code', depts)}
      {sel('pajak', 'Pajak PPN', PPN.map(t => <option key={t}>{t}</option>))}
      {sel('pph', 'Pajak PPh', PPH.map(t => <option key={t}>{t}</option>))}
      <div className="w"><div className="lab">Brand, persen, dan bagian DPP</div>
        {d.brand.map((b, i) => <div className="br" key={b.id}><span>{brand(b.id)[1]}</span>
          <input type="number" step="any" inputMode="decimal" aria-label={'Persen ' + brand(b.id)[1]} value={b.p} onChange={e => set({ brand: d.brand.map(x => x === b ? { ...b, p: e.target.value } : x) })} />
          <output>{rp(am[i])}</output><button className="t del" onClick={() => set({ brand: even(d.brand.filter(x => x !== b).map(x => x.id)) })}>Hapus</button></div>)}
        <div className="ba"><select aria-label="Tambah brand" value="" onChange={e => set({ brand: even([...d.brand.map(b => b.id), e.target.value]) })}><option value="">+ Tambah brand</option>{M.BR.filter(b => !d.brand.some(x => x.id === String(b[0]))).map(b => <option key={b[0]} value={b[0]}>{b[1]}</option>)}</select>
          {d.brand.length > 1 && <button className="t" onClick={() => set({ brand: even(d.brand.map(b => b.id)) })}>Bagi rata</button>}
          {pat && <button className="t" onClick={() => set({ brand: pat })}>Pakai pola invoice terakhir</button>}</div></div>
      <label className="w">Deskripsi invoice<textarea value={d.ket} onChange={e => set({ ket: e.target.value })} /></label>
      <label className="w">Catatan (PPh, reimbursement, dll.)<textarea value={d.catatan} onChange={e => set({ catatan: e.target.value })} /></label>
      <div className="w"><button className="t del" onClick={onRemove}>Hapus invoice ini</button></div>
    </div>
  </article>;
}
