// Master data <-> Excel. Dipakai di browser untuk unduh format dan membaca file, dan di server untuk memeriksa ulang sebelum disimpan.
// Sheet dikenali dari judul kolomnya, jadi format dari aplikasi maupun file asli (Master Contact, DEPT CODE, COA ODOO, pembagian brand) bisa dibaca.
export const NAMA = { SR: 'Toko & Brand', V: 'Vendor', DP: 'Dept', BR: 'Brand', C: 'COA', T: 'Pajak' };
const KODE = { VL: '21', VD: '51', AP: '32', KC: '24' }, kodeOf = ref => Object.keys(KODE).find(k => KODE[k] === ref);
const same = (a, b) => a.length === b.length && a.every(x => b.includes(x));
const teks = v => v == null ? '' : String(v).trim();
const key = v => teks(v).toUpperCase().replace(/\s+/g, ' ');
const kata = s => key(s).replace(/\(.*?(\)|$)/g, ' ').replace(/[^A-Z0-9]+/g, ' ').split(' ').filter(w => w && !['PT', 'CV', 'TBK'].includes(w)).sort().join(' ');
const id = v => /^\d+$/.test(teks(v)) && +v > 0 ? +v : 0;
const kode = (v, n) => /^\d+$/.test(teks(v)) ? teks(v).padStart(n, '0') : ''; // Excel suka menghapus nol di depan: 1 -> 001
const rata = n => Array.from({ length: n }, (_, i) => i < n - 1 ? +(100 / n).toFixed(2) : +(100 - +(100 / n).toFixed(2) * (n - 1)).toFixed(2));
// Persen brand satu toko: dari master, atau dari invoice listrik terakhir bila brand-nya sama
const persen = (m, c) => { const x = m.SR[c], s = m.S?.[c]; return x.p || (s && same(x.b, s.map(y => y[0])) ? x.b.map(r => s.find(y => y[0] === r)[1]) : null); };

/* ---------- unduh format berisi data sekarang ---------- */
export function toSheets(m) {
  const V = new Map(m.V), dp = new Map(m.DP.map(d => [d[1], d])), br = r => kodeOf(r) || m.BR.find(b => b[2] === r)?.[1] || r;
  const toko = Object.entries(m.SR || {}).map(([c, x], i) => [i + 1, c, dp.get(c)?.[2] || '', V.get(x.v) || '', x.v || '', x.b.map(br).join(','), x.b.length > 1 ? persen(m, c)?.join(' / ') || '' : '']);
  const petunjuk = [
    ['FORMAT MASTER DATA SCAN INVOICE'], [`Isi file ini adalah data yang sedang dipakai aplikasi${m.tgl ? ', per ' + m.tgl : ''}.`], [],
    ['CARA PAKAI'],
    ['1. Ubah, tambah, atau hapus baris di sheet yang perlu saja. Jangan ubah judul kolom di baris pertama.'],
    ['2. Isi satu sheet menggantikan SELURUH data lama bagian itu. Baris yang dihapus dari sheet akan terhapus dari aplikasi.'],
    ['3. Sheet yang tidak mau diubah boleh dibiarkan atau dihapus, datanya tetap.'],
    ['4. Simpan sebagai .xlsx, upload di menu Master data, cek ringkasan perubahannya, lalu klik Simpan.'], [],
    ['SHEET', 'KOLOM', 'ATURAN'],
    [NAMA.SR, 'Dept Code', 'Wajib, 3 angka, harus ada di sheet Dept'],
    [NAMA.SR, 'SHOWROOM, VENDOR', 'Hanya untuk dibaca. Yang dipakai adalah Dept Code dan ID VENDOR'],
    [NAMA.SR, 'ID VENDOR', 'Harus ada di sheet Vendor. Satu ID saja, boleh kosong'],
    [NAMA.SR, 'BRAND', 'Wajib. VL = Valino, VD = Valino Ladies, AP = Arnold Palmer, KC = Kent&Crew, pisahkan dengan koma. Brand lain ditulis namanya'],
    [NAMA.SR, 'PERSEN', 'Urutannya sama dengan BRAND, pisahkan dengan garis miring, jumlah 100. Contoh BRAND VL,VD,AP dengan PERSEN 25 / 25 / 50. Kosong = dibagi rata'],
    [NAMA.V, 'ID Vendor, Nama Vendor', 'Wajib. ID dari Odoo (angka di belakang res_partner_), tidak boleh dobel'],
    [NAMA.DP, 'Dept Code, ID Dept, Nama Dept', 'Wajib. ID Dept = ID analytic account di Odoo'],
    [NAMA.DP, 'Status', 'Isi TUTUP untuk toko yang sudah tutup, kosong bila masih buka'],
    [NAMA.BR, 'ID Brand, Nama Brand', 'Wajib. Kode Brand dipakai di kolom Brand pada Excel upload. Awalan adalah huruf di depan deskripsi (V-, D-, P-)'],
    [NAMA.C, 'Kode Akun, Nama Akun', 'Wajib. Isi akun yang boleh dipilih di form'],
    [NAMA.T, 'Nama Pajak', 'Wajib. Tulis persis seperti di Odoo'],
  ];
  return [['Petunjuk', petunjuk],
    [NAMA.SR, [['NO', 'Dept Code', 'SHOWROOM', 'VENDOR', 'ID VENDOR', 'BRAND', 'PERSEN'], ...toko]],
    [NAMA.V, [['ID Vendor', 'Nama Vendor'], ...m.V]],
    [NAMA.DP, [['Dept Code', 'ID Dept', 'Nama Dept', 'Status'], ...m.DP.map(d => [d[1], d[0], d[2], d[3] ? 'TUTUP' : ''])]],
    [NAMA.BR, [['ID Brand', 'Nama Brand', 'Kode Brand', 'Awalan'], ...m.BR]],
    [NAMA.C, [['Kode Akun', 'Nama Akun'], ...m.C]],
    [NAMA.T, [['Nama Pajak'], ...m.T.map(t => [t])]]];
}

/* ---------- baca file ---------- */
// X = library xlsx. Baris kosong di atas ikut dihitung supaya nomor baris di pesan sama dengan di Excel.
export function readBook(X, buf) {
  const w = X.read(buf);
  return w.SheetNames.map(n => {
    const s = w.Sheets[n]; if (!s['!ref']) return [n, []];
    const r = X.utils.decode_range(s['!ref']); r.s.r = 0; r.s.c = 0;
    return [n, X.utils.sheet_to_json(s, { header: 1, raw: true, defval: null, blankrows: true, range: r })];
  });
}

const JENIS = [ // [bagian, kolom wajib], yang paling khas lebih dulu
  ['SR', ['DEPT CODE', 'ID VENDOR', 'BRAND']], ['V', ['ID VENDOR', 'NAMA VENDOR']], ['DP', ['DEPT CODE', 'ID DEPT', 'NAMA DEPT']], ['BR', ['ID BRAND', 'NAMA BRAND', 'KODE BRAND']],
  ['C', ['KODE AKUN', 'NAMA AKUN']], ['T', ['NAMA PAJAK']],
  ['kontak', ['EXTERNAL ID', 'COMPLETE NAME', 'TAGS']], ['dept', ['REFERENCE', 'ID', 'ANALYTIC ACCOUNT', 'PLAN']], ['coa', ['CODE', 'ACCOUNT NAME', 'TYPE']],
];
// sheets: [[nama, baris[][]]]. Hasil: { m: master gabungan, ganti: bagian yang diganti, salah, ingat, lewat }
export function readSheets(sheets, old) {
  const m = structuredClone(old), ganti = [], salah = [], ingat = [], lewat = []; let toko = null;
  const put = (k, v, asal) => {
    if (ganti.includes(k)) salah.push(`Data ${NAMA[k]} ada di lebih dari satu sheet (${asal}). Sisakan satu saja.`);
    else if (!v.length) salah.push(`Sheet ${asal} tidak berisi data ${NAMA[k]}.`);
    else { ganti.push(k); m[k] = v; }
  };
  for (const [nama, rows] of sheets) {
    if (nama === 'Petunjuk') continue;
    let hit = null, at = 0;
    for (let i = 0; i < Math.min(8, rows.length) && !hit; i++) { const h = rows[i].map(key); hit = JENIS.find(([, need]) => need.every(n => h.includes(n))); at = i; }
    if (rows[at]?.map(key).includes('NO INVOICE')) { salah.push(`Sheet ${nama} adalah file upload invoice, bukan master data.`); continue; }
    if (!hit) { // judul kolom rusak pada sheet format aplikasi harus ketahuan, bukan dilewati diam-diam
      const k = Object.keys(NAMA).find(k => key(NAMA[k]) === key(nama));
      if (k) salah.push(`Sheet ${nama}: judul kolom tidak lengkap, harus ada ${JENIS.find(j => j[0] === k)[1].join(', ')}.`); else lewat.push(nama);
      continue;
    }
    const h = rows[at].map(key), body = rows.slice(at + 1).map((r, i) => ({ r, no: at + i + 2 })).filter(x => x.r.some(c => teks(c)));
    const err = (no, t) => { salah.push(`${nama} baris ${no}: ${t}`); }, get = (x, n) => teks(x.r[h.indexOf(n)]);
    // tabel sederhana: tiap baris diperiksa, ID (kolom pertama hasil) tidak boleh dobel
    const table = (k, fn) => {
      const seen = new Map(), out = [];
      for (const x of body) {
        const v = fn(x); if (!v) continue;
        const i = String(v[0]); if (seen.has(i)) { err(x.no, `${i} sudah ada di baris ${seen.get(i)}`); continue; }
        seen.set(i, x.no); out.push(v);
      }
      put(k, out, nama);
    };
    switch (hit[0]) {
      case 'SR':
        if (toko) salah.push(`Data ${NAMA.SR} ada di lebih dari satu sheet (${nama}). Sisakan satu saja.`);
        toko = { nama, body, get, err, persen: h.includes('PERSEN') }; break;
      case 'V': table('V', x => { const i = id(get(x, 'ID VENDOR')), n = get(x, 'NAMA VENDOR'); return i && n ? [i, n] : err(x.no, !i ? `ID Vendor "${get(x, 'ID VENDOR')}" harus angka` : 'Nama Vendor kosong'); }); break;
      case 'DP': table('DP', x => {
        const i = id(get(x, 'ID DEPT')), c = kode(get(x, 'DEPT CODE'), 3), n = get(x, 'NAMA DEPT'), s = key(get(x, 'STATUS'));
        if (s && s !== 'TUTUP' && s !== 'BUKA') return err(x.no, `Status "${s}" tidak dikenal, isi TUTUP atau kosongkan`);
        return i && c.length === 3 && n ? [i, c, n, s === 'TUTUP' ? 1 : 0] : err(x.no, 'Dept Code (3 angka), ID Dept (angka), dan Nama Dept wajib diisi');
      }); break;
      case 'BR': table('BR', x => { const i = id(get(x, 'ID BRAND')), n = get(x, 'NAMA BRAND'), k = get(x, 'KODE BRAND'); return i && n ? [i, n, k === '0' ? '00' : k, get(x, 'AWALAN').toUpperCase()] : err(x.no, 'ID Brand (angka) dan Nama Brand wajib diisi'); }); break;
      case 'C': table('C', x => { const c = kode(get(x, 'KODE AKUN'), 6), n = get(x, 'NAMA AKUN'); return c.length === 6 && n ? [c, n] : err(x.no, 'Kode Akun (6 angka) dan Nama Akun wajib diisi'); }); break;
      case 'T': put('T', [...new Set(body.map(x => get(x, 'NAMA PAJAK')).filter(Boolean))], nama); break;
      case 'kontak': { // ekspor kontak Odoo: hanya ID dan nama vendor yang diambil, rekening, NPWP, telepon, dan email tidak disimpan
        put('V', body.filter(x => /vendor/i.test(get(x, 'TAGS'))).map(x => [id(get(x, 'EXTERNAL ID').match(/res_partner_(\d+)/)?.[1]), get(x, 'COMPLETE NAME')]).filter(v => v[0] && v[1]), nama);
        const t = h.includes('PURCHASE TAXES') ? [...new Set(body.map(x => get(x, 'PURCHASE TAXES')).filter(Boolean))].sort() : [];
        if (t.length) put('T', t, nama); break;
      }
      case 'dept': { // DEPT CODE: tabel dept di kiri, tabel brand di kanan. Di bawah tulisan SUDAH TUTUP = toko tutup
        const D = [], B = [], j = h.indexOf('REFERENCE', h.indexOf('REFERENCE', h.indexOf('PLAN')) + 1); let tutup = 0;
        for (const { r } of body) {
          if (/SUDAH TUTUP/i.test(r.map(teks).join(' '))) tutup = 1;
          if (/^\d{3}$/.test(teks(r[0])) && id(r[1])) D.push([id(r[1]), teks(r[0]), teks(r[2]), tutup]);
          if (j > 0 && key(r[j + 3]) === 'BRAND' && id(r[j + 1])) B.push([id(r[j + 1]), teks(r[j + 2]), teks(r[j + 4]), teks(r[j])]);
        }
        put('DP', D, nama); if (B.length) put('BR', B, nama); break;
      }
      case 'coa': put('C', body.filter(x => ['Expenses', 'Prepayments'].includes(get(x, 'TYPE')) || /^1701[1-6]0$|^1703|^190100$|^107900$/.test(get(x, 'CODE'))).map(x => [get(x, 'CODE'), get(x, 'ACCOUNT NAME')]), nama);
    }
  }

  // toko diperiksa terakhir karena bergantung pada dept, vendor, dan brand yang baru
  const V = new Map(m.V), dp = new Map(m.DP.map(d => [d[1], d]));
  if (toko) {
    const SR = {}, { body, get, err, nama } = toko;
    for (const x of body) {
      const ct = get(x, 'DEPT CODE'), c = kode(ct, 3), raw = get(x, 'BRAND'); if (!ct && !raw) continue; // baris yang baru berisi nomor urut
      const d = dp.get(c); if (!d) { err(x.no, `Dept Code "${ct}" tidak ada di master dept`); continue; }
      if (SR[c]) { err(x.no, `Dept Code ${c} dobel`); continue; }
      const b = raw.split(/[,;\/]+/).map(teks).filter(Boolean).map(t => {
        const r = KODE[key(t)] || m.BR.find(y => key(y[1]) === key(t))?.[2];
        if (!r) err(x.no, `brand "${t}" tidak dikenal. Pakai VL, VD, AP, KC, atau nama brand yang punya Kode Brand`); return r || '';
      });
      if (!b.length) err(x.no, 'BRAND kosong'); else if (new Set(b).size < b.length) err(x.no, `brand dobel di "${raw}"`);
      const vt = get(x, 'ID VENDOR'), v = id(vt), vn = get(x, 'VENDOR'), e = { b, v }, op = old.SR?.[c];
      if (v && !V.has(v)) err(x.no, `ID VENDOR ${v} tidak ada di master vendor`);
      else if (vt && !v) ingat.push(`${nama} baris ${x.no} (${d[2]}): ID VENDOR "${vt}" bukan satu angka ID, jadi dikosongkan`);
      else if (v && vn && kata(vn) !== kata(V.get(v))) ingat.push(`${nama} baris ${x.no} (${d[2]}): nama vendor "${vn}" berbeda dengan ID ${v} di master vendor (${V.get(v)})`);
      if (d[3]) ingat.push(`${nama} baris ${x.no} (${d[2]}): toko ini ditandai TUTUP di master dept`);
      const pt = toko.persen ? get(x, 'PERSEN') : '';
      if (pt) {
        const p = pt.split(/[\/;]+/).map(t => +t.replace('%', '').replace(',', '.').trim());
        if (p.length !== b.length) err(x.no, `PERSEN "${pt}" berisi ${p.length} angka, padahal brand ada ${b.length}. Tulis seperti 25 / 25 / 50`);
        else if (!p.every(y => y > 0) || Math.abs(p.reduce((a, y) => a + y, 0) - 100) > .05) err(x.no, `PERSEN "${pt}" harus berjumlah 100`);
        else if (b.length > 1) e.p = p;
      } else if (toko.persen) { if (b.length > 1) e.p = rata(b.length); }
      else if (op?.p && same(op.b, b)) e.p = b.map(r => op.p[op.b.indexOf(r)]); // file lama tanpa kolom PERSEN: persen yang sudah ada dipertahankan
      SR[c] = e;
    }
    if (Object.keys(SR).length) { m.SR = SR; ganti.unshift('SR'); } else salah.push(`Sheet ${nama} tidak berisi data toko.`);
  } else for (const [c, x] of Object.entries(m.SR || {})) { // toko lama jangan sampai menunjuk ke data yang dihapus
    const t = dp.get(c)?.[2] || c;
    if (!dp.has(c)) salah.push(`Dept ${c} dipakai di ${NAMA.SR}, tetapi tidak ada di data dept yang baru.`);
    if (x.v && !V.has(x.v)) salah.push(`Vendor ID ${x.v} dipakai toko ${t}, tetapi tidak ada di data vendor yang baru.`);
    for (const r of x.b) if (!m.BR.some(b => b[2] === r)) salah.push(`Kode brand ${r} dipakai toko ${t}, tetapi tidak ada di data brand yang baru.`);
  }
  if (!ganti.length && !salah.length) salah.push('Isi file tidak dikenali. Unduh format dari aplikasi, isi, lalu upload lagi.');
  return { m, ganti, salah, ingat, lewat };
}

/* ---------- ringkasan perubahan ---------- */
export function diff(a, b, ganti) {
  const list = (m, k) => {
    if (k === 'T') return new Map(m.T.map(t => [t, t]));
    if (k !== 'SR') return new Map(m[k].map(r => [String(r[0]), k === 'DP' ? `${r[1]} ${r[2]}${r[3] ? ' (tutup)' : ''}` : r.filter(x => x !== '').join(' ')]));
    const V = new Map(m.V), dp = new Map(m.DP.map(d => [d[1], d[2]]));
    return new Map(Object.entries(m.SR || {}).map(([c, x]) => {
      const p = persen(m, c) || rata(x.b.length);
      return [c, `${c} ${dp.get(c) || ''}: ${x.b.map((r, i) => (kodeOf(r) || m.BR.find(y => y[2] === r)?.[1] || r) + (x.b.length > 1 ? ' ' + Math.round(p[i] * 10) / 10 + '%' : '')).join(', ')}, ${V.get(x.v) || 'tanpa vendor'}`];
    }));
  };
  return ganti.map(k => {
    const x = list(a, k), y = list(b, k), o = { k, nama: NAMA[k], lama: x.size, jumlah: y.size, tambah: [], ubah: [], hapus: [] };
    for (const [i, t] of y) if (!x.has(i)) o.tambah.push(t); else if (x.get(i) !== t) o.ubah.push(`${x.get(i)}  →  ${t}`);
    for (const [i, t] of x) if (!y.has(i)) o.hapus.push(t);
    return o;
  });
}

// Pemeriksaan bentuk di server sebelum disimpan. null bila benar, atau nama bagian yang salah
export function invalid(m) {
  const s = v => typeof v === 'string' && v.length <= 300, rows = (a, max, f) => Array.isArray(a) && a.length > 0 && a.length <= max && a.every(r => Array.isArray(r) && f(r)), n = Number.isInteger;
  if (!m || typeof m !== 'object') return 'isi';
  if (!rows(m.V, 20000, r => n(r[0]) && s(r[1]))) return NAMA.V;
  if (!rows(m.DP, 5000, r => n(r[0]) && /^\d{3}$/.test(r[1]) && s(r[2]))) return NAMA.DP;
  if (!rows(m.BR, 500, r => n(r[0]) && s(r[1]) && s(r[2]) && s(r[3]))) return NAMA.BR;
  if (!rows(m.C, 2000, r => /^\d{6}$/.test(r[0]) && s(r[1]))) return NAMA.C;
  if (!Array.isArray(m.T) || !m.T.length || m.T.length > 500 || !m.T.every(s)) return NAMA.T;
  const toko = ([c, x]) => /^\d{3}$/.test(c) && Array.isArray(x?.b) && x.b.length && x.b.every(r => m.BR.some(b => b[2] === r)) && n(x.v) && (!x.p || (x.p.length === x.b.length && x.p.every(Number.isFinite)));
  return m.SR && Object.entries(m.SR).every(toko) ? null : NAMA.SR;
}
