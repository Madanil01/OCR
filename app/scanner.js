'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { M, PPH, PPN, brand, even, issues, num, pattern, prepare, r2, rp, setMaster, sheets, split, vendorId, vendors, UANG, angka, uang, bacaAngka, namaSR, gantiToko } from '../lib/master';
import { isPdf, ocr, pdfPages, store, toCanvas } from '../lib/ocr';
import { parseInvoice } from '../lib/parse';
import { aturPeriode, dariKartu, gantiPeriode, isiOtomatis, pasangPeriode, periksa, periode, rentang, tanda } from '../lib/riwayat';
import { catatTagihan } from './actions';
import MasterPanel from './master-panel';
import RiwayatPanel from './riwayat-panel';

const jpeg = (c, q) => new Promise(r => c.toBlob(r, 'image/jpeg', q));

export default function Scanner({ master, canSave, canUndo, riwayat }) {
  setMaster(master); const router = useRouter();
  const [rows, setRows] = useState([]), [job, setJob] = useState(null), [msg, setMsg] = useState(''), [zoom, setZoom] = useState(null), [sure, setSure] = useState(false);
  const dlg = useRef(null), busy = !!job;

  useEffect(() => { store(s => s.getAll(), 'readonly').then(x => x?.length && setRows(r => r.length ? r : x.filter(y => y.data?.brand))); }, []);
  useEffect(() => { if (zoom) dlg.current.showModal(); }, [zoom]);

  const checks = rows.map(r => {
    const c = issues(r.data, rows), h = periksa(r, riwayat, rows), yakin = r.data.yakin === tanda(r.data);
    return { bad: [...c.bad, ...(yakin ? [] : h.dobel.map(t => 'Kemungkinan dobel. ' + t))], warn: [...c.warn, ...(yakin ? h.dobel.map(t => 'Dinyatakan bukan dobel. ' + t) : []), ...h.warn], h, yakin, catat: riwayat.some(x => x.src === r.id) };
  }), nb = checks.filter(c => c.bad.length).length, total = Object.entries(rows.reduce((g, r) => { (g[r.data.uang || 'IDR'] ||= []).push(r); return g; }, {})).map(([c, a]) => uang(r2(a.reduce((s, r) => s + num(r.data.total), 0)), c)).join(' + ');

  function change(id, patch) {
    setRows(rs => rs.map(r => {
      if (r.id !== id) return r;
      const n = { ...r, data: { ...r.data, ...patch, ragu: (r.data.ragu || []).filter(x => !(x[0] in patch)) } }; // peringatan hilang setelah field-nya dikoreksi
      store(s => s.put(n)); return n;
    }));
  }
  const remove = id => { setRows(rs => rs.filter(r => r.id !== id)); store(s => s.delete(id)); };

  // periode lanjutan dari database tagihan, bila toko dan jenisnya sudah pernah ditagih
  const oto = (r, list) => ({ ...r, data: { ...r.data, ...isiOtomatis(r, riwayat, list) } });
  async function scan(src, turn, label) {
    let first;
    for (const t of turn == null ? [0, 1, 3, 2] : [turn]) { // foto menyamping atau terbalik: dicoba diputar sendiri
      const c = await toCanvas(src, t), lines = await ocr(await createImageBitmap(c), p => setJob({ label: t && turn == null ? label + ', mencoba posisi lain' : label, p }));
      if (lines.length < 5) continue;
      const data = parseInvoice(lines), r = async () => ({ data: prepare(data), img: await jpeg(c, .8) });
      if (data.dpp && (data.no || data.tgl)) return r();
      first ??= await r();
    }
    if (!first) throw new Error('teks tidak terbaca, coba foto lebih dekat dan terang');
    return first;
  }
  // Satu PDF = satu invoice. Halaman berikutnya dibaca hanya bila nominal belum ketemu di halaman sebelumnya.
  async function scanPdf(file, label) {
    const pdf = await pdfPages(file); let lines = [], y = 0, img, data;
    try {
      for (let i = 1; i <= pdf.count; i++) {
        const c = await pdf.page(i); img ??= await jpeg(c, .8);
        const l = await ocr(await createImageBitmap(c), p => setJob({ label: pdf.count > 1 ? `${label}, halaman ${i}` : label, p }));
        lines = [...lines, ...l.map(x => ({ ...x, y: x.y + y }))]; y += c.height;
        if (lines.length < 5) continue;
        data = parseInvoice(lines); if (data.dpp && data.ppn && data.no) break;
      }
    } finally { pdf.close(); }
    if (!data) throw new Error('teks tidak terbaca');
    return { data: prepare(data), img };
  }
  async function read(files) {
    const all = [...files]; files = all.filter(f => f.type.startsWith('image/') || isPdf(f)); if (busy || !all.length) return;
    if (!files.length) { setMsg('File harus berupa foto (JPG, PNG) atau PDF.'); return; }
    const fail = [], baru = []; setMsg('');
    for (let i = 0; i < files.length; i++) {
      const label = files.length > 1 ? `Membaca ${i + 1} dari ${files.length}` : 'Membaca invoice'; setJob({ label, p: 0 });
      try { const r = oto({ id: Date.now() + '-' + i, ...await (isPdf(files[i]) ? scanPdf(files[i], label) : scan(files[i], null, label)) }, [...rows, ...baru]); baru.push(r); store(s => s.put(r)); setRows(x => [...x, r]); }
      catch (e) { fail.push(`${files[i].name} (${e.message})`); }
    }
    setJob(null); setMsg(fail.length ? 'Gagal dibaca: ' + fail.join(', ') : 'Selesai. Cocokkan dengan dokumen asli sebelum diunduh.');
  }
  async function turn(r) {
    setJob({ label: 'Memutar dan membaca ulang', p: 0 }); setMsg('');
    try { const n = oto({ id: r.id, ...await scan(r.img, 1, 'Memutar dan membaca ulang') }, rows); store(s => s.put(n)); setRows(x => x.map(y => y.id === r.id ? n : y)); }
    catch (e) { setMsg('Gagal dibaca: ' + e.message); }
    setJob(null);
  }
  async function download() {
    try {
      const X = await import('xlsx'), wb = X.utils.book_new(), t = new Date(), p = n => String(n).padStart(2, '0');
      for (const [name, a] of sheets(rows)) {
        const ws = X.utils.aoa_to_sheet(a);
        ws['!cols'] = a[0].map((_, c) => ({ wch: Math.min(45, Math.max(8, ...a.map(x => x[c] == null ? 0 : x[c].z ? 13 : String(x[c]).length + 1))) }));
        X.utils.book_append_sheet(wb, ws, name);
      }
      const daftar = rows.map(dariKartu);
      X.writeFile(wb, `upload_invoice_${t.getFullYear()}${p(t.getMonth() + 1)}${p(t.getDate())}_${p(t.getHours())}${p(t.getMinutes())}.xlsx`);
      if (!canSave) { setMsg('Excel terunduh. Tagihan belum dicatat karena penyimpanan belum aktif.'); return; }
      let e; try { e = await catatTagihan(daftar); } catch { e = 'Koneksi terputus.'; }
      setMsg(e ? `Excel terunduh, tetapi tagihan BELUM tercatat di database: ${e} Klik Unduh Excel sekali lagi.` : `Excel terunduh dan ${rows.length} invoice tercatat di database tagihan.`); if (!e) router.refresh();
    } catch (e) { setMsg('Excel gagal dibuat: ' + e.message); }
  }
  function clear() {
    if (!sure) { setSure(true); setTimeout(() => setSure(false), 4000); return; }
    setSure(false); setRows([]); setMsg(''); store(s => s.clear());
  }

  return <>
    <h1>Scan invoice non-PO</h1>
    <p>Foto atau upload invoice, cek hasil bacanya, lalu unduh Excel untuk Odoo. Foto diproses di perangkat ini dan tidak dikirim ke mana pun.</p>
    <div className="pick" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); read(e.dataTransfer.files); }}>
      <label className={'btn' + (busy ? ' off' : '')}>Foto invoice<input id="cam" type="file" accept="image/*" capture="environment" disabled={busy} onChange={e => { const f = [...e.target.files]; e.target.value = ''; read(f); }} /></label>
      <label className={'btn alt' + (busy ? ' off' : '')}>Upload foto / PDF<input id="gal" type="file" accept="image/*,application/pdf" multiple disabled={busy} onChange={e => { const f = [...e.target.files]; e.target.value = ''; read(f); }} /></label>
      <span>Satu foto atau satu PDF untuk satu invoice, boleh pilih banyak sekaligus. Posisi tegak, seluruh kertas masuk, hindari bayangan.</span>
    </div>
    {job && <div className="job" role="status">{job.label}{job.p ? ` ${Math.round(job.p * 100)}%` : ', menyiapkan…'}<progress value={job.p || undefined} max="1" /></div>}
    {msg && <div className="msg" role="status">{msg}</div>}
    <datalist id="vendor">{vendors.map(v => <option key={v[1]} value={v[0]} />)}</datalist>
    {rows.length > 0 && <div className="bar">
      <b>{rows.length} invoice, total {total}{nb ? ` · ${nb} belum lengkap` : ''}</b>
      <button className="t del" onClick={clear} disabled={busy}>{sure ? 'Klik lagi untuk hapus' : 'Hapus semua'}</button>
      <button id="dl" onClick={download} disabled={busy || nb > 0}>Unduh Excel</button>
    </div>}
    {rows.map((r, i) => <Card key={r.id} r={r} check={checks[i]} busy={busy} lanjut={data => isiOtomatis({ id: r.id, data }, riwayat, rows)} set={p => change(r.id, p)} onZoom={setZoom} onTurn={() => turn(r)} onRemove={() => remove(r.id)} />)}
    <RiwayatPanel riwayat={riwayat} canSave={canSave} busy={busy} />
    <MasterPanel master={master} canSave={canSave} canUndo={canUndo} busy={busy} />
    <dialog ref={dlg} onClick={() => dlg.current.close()} onClose={() => setZoom(null)}>{zoom && <img src={zoom} alt="Invoice ukuran besar" />}</dialog>
  </>;
}

function Card({ r, check: { bad, warn, h, yakin, catat }, set, busy, lanjut, onZoom, onTurn, onRemove }) {
  const d = r.data, [src, setSrc] = useState('');
  useEffect(() => { const u = URL.createObjectURL(r.img); setSrc(u); return () => URL.revokeObjectURL(u); }, [r.img]);
  const depts = useMemo(() => M.DP.map(x => [String(x[0]), `${x[1]} ${x[2]}${x[3] ? ' (tutup)' : ''}`]), [M]); // dihitung ulang setelah master diperbarui
  const akuns = useMemo(() => M.C.map(c => [String(c[0]), c.join(' '), KATA[c[0]]]), [M]);
  const inp = (k, label, props = {}) => <label>{label}<input value={d[k] ?? ''} onChange={e => set({ [k]: e.target.value })} {...props} /></label>;
  const cur = d.uang || 'IDR', nom = (k, label) => <Nominal key={k + cur} label={`${label} (${UANG[cur].s})`} value={d[k]} cur={cur} onChange={v => set({ [k]: v })} />;
  const sel = (k, label, opts) => <label>{label}<select value={d[k] ?? ''} onChange={e => set({ [k]: e.target.value })}><option value="">(kosong)</option>{opts}</select></label>;
  // ganti toko: brand, nama showroom, dan nama toko di deskripsi ikut berubah
  // ganti toko: periode otomatis dihitung ulang dari tagihan terakhir toko baru, kecuali periodenya sudah diubah sendiri
  const gantiDept = id => { const br = pattern(id), t = namaSR(id, (br || d.brand).map(b => b.id)), p = { dept: id, ...(br ? { brand: br } : {}), ...(t ? { toko: t.toko, ket: gantiToko(d.ket, `-SR ${t.toko}${t.tags && d.jenis !== 'LAIN' ? ' ' + t.tags : ''}`) } : {}) }; return d.manual ? p : { ...p, ...lanjut({ ...d, ...p }) }; };
  const alt = !d.oto && d.manual ? lanjut({ ...d, baca: periode(d.ket, true) || d.baca }) : null; // periode sudah dipilih sendiri: tawarkan lanjutan database
  const pr = periode(d.ket, true), setPer = (k, v) => { if (!v) return; const x = aturPeriode(pr, k, v); set({ ket: gantiPeriode(d.ket, x.dari, x.sampai), oto: '', manual: true }); };
  const am = split(d), pat = pattern(d.dept), list = [...bad, ...warn];
  return <article className="card">
    <div className="pic">
      <button className="im" title="Perbesar" onClick={() => onZoom(src)}>{src && <img src={src} alt={'Invoice ' + d.no} />}</button>
      <button className="t" onClick={onTurn} disabled={busy}>Putar 90° dan baca ulang</button>
    </div>
    <div className="grid">
      <div className={'st w ' + (bad.length ? 'bad' : warn.length ? 'warn' : 'ok')}>{bad.length ? 'Belum bisa diekspor' : warn.length ? 'Perlu dicek' : 'Hitungan cocok'}{list.length > 0 && <ul>{list.map(t => <li key={t}>{t}</li>)}</ul>}
        {h.dobel.length > 0 && !yakin && <button className="t" onClick={() => set({ yakin: tanda(d) })}>Sudah dicek, ini bukan dobel</button>}</div>
      <div className="w rwk"><div className="lab">Tagihan terakhir toko ini{catat ? ' (invoice ini sudah tercatat di database)' : ''}</div>
        {h.akhir ? <><Lalu x={h.akhir} />
          {h.saran && <button className="t" onClick={() => set({ ket: pasangPeriode(d.ket, h.saran) })}>Pakai periode lanjutan {h.saran}</button>}
          {h.lalu.length > 1 && <details><summary>Tagihan sebelumnya: {h.lalu.length - 1}</summary>{h.lalu.slice(1, 13).map((x, i) => <Lalu key={i} x={x} />)}</details>}</>
          : <div>Belum ada di database untuk toko dan jenis tagihan ini.</div>}</div>
      {inp('no', 'No invoice', { autoCapitalize: 'characters' })}
      {inp('tgl', 'Tanggal', { type: 'date' })}
      {inp('due', 'Jatuh tempo', { type: 'date' })}
      <label>ID vendor<input value={vendorId(d.supplier) ?? ''} readOnly tabIndex={-1} /></label>
      {inp('supplier', 'Supplier (nama kontak Odoo)', { list: 'vendor' })}
      {inp('customer', 'Customer')}
      <label>Mata uang<select value={cur} onChange={e => set({ uang: e.target.value })}>{Object.entries(UANG).map(([c, u]) => <option key={c} value={c}>{u.s === c ? c : `${u.s} (${c})`}</option>)}</select></label>
      {nom('dpp', 'DPP')}{nom('ppn', 'PPN')}{nom('meterai', 'Meterai')}{nom('total', 'Total')}
      <Pilih label="Akun biaya" value={d.akun} opts={akuns} onChange={v => set({ akun: v })} />
      {inp('toko', 'Nama showroom')}
      <Pilih label="Dept code" value={d.dept} opts={depts} onChange={v => set(gantiDept(v))} />
      {sel('pajak', 'Pajak PPN', PPN.map(t => <option key={t}>{t}</option>))}
      {sel('pph', 'Pajak PPh', PPH.map(t => <option key={t}>{t}</option>))}
      <div className="w"><div className="lab">Brand, persen, dan bagian DPP</div>
        {d.brand.map((b, i) => <div className="br" key={b.id}><span>{brand(b.id)[1]}</span>
          <input type="number" step="any" inputMode="decimal" aria-label={'Persen ' + brand(b.id)[1]} value={b.p} onChange={e => set({ brand: d.brand.map(x => x === b ? { ...b, p: e.target.value } : x) })} />
          <output>{angka(am[i], cur)}</output><button className="t del" onClick={() => set({ brand: even(d.brand.filter(x => x !== b).map(x => x.id)) })}>Hapus</button></div>)}
        <div className="ba"><Pilih label="Tambah brand" sembunyi kosong="+ Tambah brand (ketik untuk cari)" value="" opts={M.BR.filter(b => !d.brand.some(x => x.id === String(b[0]))).map(b => [String(b[0]), b[1], `${b[0]} ${KODE[b[0]] || ''}`])} onChange={v => v && set({ brand: even([...d.brand.map(b => b.id), v]) })} />
          {d.brand.length > 1 && <button className="t" onClick={() => set({ brand: even(d.brand.map(b => b.id)) })}>Bagi rata</button>}
          {pat && <button className="t" onClick={() => set({ brand: pat })}>Pakai master brand</button>}</div></div>
      <label>Periode dari<input type="date" value={pr?.dari || ''} onChange={e => setPer('dari', e.target.value)} /></label>
      <label>Periode sampai<input type="date" value={pr?.sampai || ''} onChange={e => setPer('sampai', e.target.value)} /></label>
      {d.oto ? <div className="w oto">Periode diisi otomatis, lanjutan dari tagihan terakhir toko ini di database (no {d.oto}). Periode yang terbaca di invoice: {d.baca ? rentang(d.baca.dari, d.baca.sampai) : 'tidak ada'}.
        {d.baca && <button className="t" onClick={() => set({ ket: gantiPeriode(d.ket, d.baca.dari, d.baca.sampai), oto: '', manual: true })}>Pakai periode di invoice</button>}</div>
        : alt?.oto ? <div className="w oto">Periode memakai yang tertulis di invoice. Lanjutan dari tagihan terakhir di database (no {alt.oto}): {(q => rentang(q.dari, q.sampai))(periode(alt.ket, true))}.
          <button className="t" onClick={() => set({ ket: alt.ket, oto: alt.oto, manual: false })}>Pakai lanjutan dari database</button></div>
        : <p className="w hint">Mengubah periode atau Dept code langsung mengubah deskripsi di bawah.</p>}
      <label className="w">Deskripsi invoice<textarea value={d.ket} onChange={e => set({ ket: e.target.value })} /></label>
      <label className="w">Catatan (PPh, reimbursement, dll.)<textarea value={d.catatan} onChange={e => set({ catatan: e.target.value })} /></label>
      <div className="w"><button className="t del" onClick={onRemove}>Hapus invoice ini</button></div>
    </div>
  </article>;
}

// kata kunci tambahan untuk pencarian (tidak tampil): nama akun Odoo berbahasa Inggris, kode singkat brand di deskripsi
const KATA = { 708000: 'listrik pln air pdam gas energi', 717000: 'sewa', 108200: 'sewa service charge promotion levy', 710000: 'telepon internet wifi pulsa', 707000: 'perbaikan servis perawatan', 709000: 'perawatan gedung pest control', 711000: 'kantor atk', 718000: 'asuransi', 716000: 'pajak izin pbb', 715000: 'konsultan jasa', 712000: 'kirim ekspedisi', 704000: 'transport perjalanan dinas', 706000: 'iklan promosi', 721000: 'kebersihan cleaning', 728000: 'kesehatan obat' };
const KODE = { 787: 'VL', 1270: 'VD', 790: 'AP', 788: 'KC kent' };
// Pilihan yang bisa dicari: klik lalu ketik sebagian nama/kode (boleh beberapa kata, urutan bebas), panah atas/bawah + Enter untuk memilih
function Pilih({ label, value, opts, onChange, kosong = '(kosong)', sembunyi }) {
  const [q, setQ] = useState(null), [i, setI] = useState(0), inp = useRef(null), ul = useRef(null);
  const now = opts.find(o => o[0] === String(value ?? ''))?.[1] || '';
  const ws = (q || '').toLowerCase().split(/\s+/).filter(Boolean);
  const hit = q == null ? [] : [...(!sembunyi && !ws.length ? [['', '(kosong)']] : []), ...opts.filter(o => { const t = `${o[1]} ${o[2] || ''}`.toLowerCase(); return ws.every(w => t.includes(w)); })];
  useEffect(() => { ul.current?.children[i]?.scrollIntoView({ block: 'nearest' }); }, [i, q]);
  const pilih = o => { setQ(null); inp.current?.blur(); if (o[0] !== String(value ?? '')) onChange(o[0]); };
  const key = e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setI(j => Math.max(0, Math.min(hit.length - 1, j + (e.key === 'ArrowDown' ? 1 : -1)))); }
    else if (e.key === 'Enter') { e.preventDefault(); if (hit[i]) pilih(hit[i]); }
    else if (e.key === 'Escape') { setQ(null); inp.current?.blur(); }
  };
  return <label className={'pl' + (sembunyi ? ' plb' : '')}><span className={sembunyi ? 'sr' : undefined}>{label}</span>
    <input ref={inp} role="combobox" aria-expanded={q != null} aria-autocomplete="list" autoComplete="off" value={q ?? now} placeholder={now || kosong}
      onFocus={() => { setQ(''); setI(0); }} onBlur={() => setQ(null)} onChange={e => { setQ(e.target.value); setI(0); }} onKeyDown={key} />
    {q != null && <ul ref={ul} role="listbox">{hit.map((o, j) => <li key={o[0]} role="option" aria-selected={j === i} onMouseEnter={() => setI(j)} onMouseDown={e => { e.preventDefault(); pilih(o); }}>{o[1]}</li>)}
      {!hit.length && <li className="no">Tidak ketemu</li>}</ul>}
  </label>;
}

const Lalu = ({ x }) => <div className="lalu"><b>{x.ket}</b><span>{x.dari ? `Periode ${rentang(x.dari, x.sampai)}, ` : ''}DPP {uang(x.dpp, x.uang)}, no {x.no}</span></div>;
// Kolom uang: saat diketik tampil apa adanya, setelah ditinggal tampil dengan pemisah ribuan. Yang disimpan selalu angka biasa
function Nominal({ label, value, cur, onChange }) {
  const [t, setT] = useState(null), tampil = value === '' || value == null ? '' : angka(value, cur);
  return <label>{label}<input className="n" inputMode="decimal" autoComplete="off" value={t ?? tampil} onFocus={() => setT(tampil)} onBlur={() => setT(null)} onChange={e => { setT(e.target.value); onChange(bacaAngka(e.target.value, cur)); }} /></label>;
}
