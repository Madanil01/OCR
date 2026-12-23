// Database tagihan: mencegah satu periode ditagih dua kali. Jenis, angsuran, dan periode dibaca dari deskripsi, sama seperti cara bagian AP membacanya.
// Satu catatan: { no, dept, toko, jenis, dari, sampai, ke, kali, dpp, tgl, ket, src } ; jenis bisa gabungan "SC+PL", src = id kartu di aplikasi
import { M, dept, num, r2, uang } from './master.js';
import { showroom } from './parse.js';

const BLN = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MEI: 5, MAY: 5, JUN: 6, JUL: 7, AGU: 8, AGT: 8, AGS: 8, AUG: 8, SEP: 9, OKT: 10, OCT: 10, NOV: 11, NOP: 11, DES: 12, DEC: 12 };
const B = '(JAN|FEB|MAR|APR|MEI|MAY|JUN|JUL|AGU|AGT|AGS|AUG|SEP|OKT|OCT|NOV|NOP|DES|DEC)[A-Z]*', Y = '(\\d{4}|\\d{2})(?!\\d)', S = '\\s*(?:-|–|S\\/?D|SAMPAI)\\s*', DM = '(\\d{1,2})\\s*\\/\\s*(\\d{1,2})';
const RE = [`(?<![\\d\\/])${DM}\\s*\\/\\s*${Y}${S}${DM}\\s*\\/\\s*${Y}`, `(?<![\\d\\/])${DM}${S}${DM}\\s*\\/\\s*${Y}`, `(?<![\\d\\/])(\\d{1,2})${S}${DM}\\s*\\/\\s*${Y}`, `(?<!\\d)(\\d{1,2})${S}(\\d{1,2})\\s*${B}[\\s'.-]*${Y}`, `\\b${B}${S}${B}[\\s'.-]*${Y}`, `\\b${B}[\\s'.-]*${Y}`].map(s => new RegExp(s));
const DAY = 864e5, ms = s => Date.parse(s), iso = t => new Date(t).toISOString().slice(0, 10), th = y => +y < 100 ? 2000 + +y : +y;
const hari = (y, m, d) => { const t = new Date(Date.UTC(y, m - 1, d)); return m >= 1 && m <= 12 && t.getUTCMonth() === m - 1 && y > 2015 && y < 2045 ? iso(t) : null; };
const akhir = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const flat = s => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const tgl = s => s.slice(8) + '/' + s.slice(5, 7) + '/' + s.slice(2, 4);
export const rentang = (a, b) => (a.slice(0, 4) !== b.slice(0, 4) ? tgl(a) : a.slice(5, 7) !== b.slice(5, 7) ? tgl(a).slice(0, 5) : a.slice(8)) + '-' + tgl(b);

export function angsuran(ket) {
  const t = String(ket).toUpperCase(), m = t.match(/(?<!\d)(\d{1,2})\s*\/\s*(\d{1,3})\s*\)/) || t.match(/INSTALL?MENT\s*(\d{1,2})\s*\/\s*(\d{1,3})/) || t.match(/RENT\s+(\d{1,2})\s*\/\s*(\d{1,3})(?=\s*-?\s*[A-Z])/);
  return m && +m[1] >= 1 && +m[1] <= +m[2] ? { ke: +m[1], kali: +m[2], teks: m[0] } : null;
}
export function jenis(ket) {
  const t = String(ket).toUpperCase(), v = t.match(/\b(ADM|RETRIBUSI|KEKURANGAN|SUSULAN|DENDA)\b/)?.[1], out = [];
  if (/LISTRIK|ELECTRI/.test(t)) out.push('LISTRIK'); if (/REVENUE|BAGI HASIL/.test(t)) out.push('REVENUE SHARING'); else if (/\bRENT(AL)?\b|\bSEWA\b/.test(t)) out.push('RENT');
  if (/\bSC\b|SERVICE CHARGE/.test(t)) out.push('SC'); if (/\bPL\b|PROMOTION LEVY/.test(t)) out.push('PL');
  return out.map(x => v ? `${x} ${v}` : x).sort().join('+'); // tagihan administrasi, retribusi, atau kekurangan bukan dobel dari tagihan utamanya
}
// semua = ikut rentang panjang (untuk isian periode di kartu). Posisi i dan panjang n dipakai untuk mengganti teks periodenya
export function periode(ket, semua) {
  const a = angsuran(ket), sp = x => ' '.repeat(x.length); let t = String(ket).toUpperCase(); if (a) t = t.replace(a.teks, sp); t = t.replace(/\(\s*\d+\s*(\/\s*\d+\s*)?\)/g, sp);
  for (let i = 0; i < RE.length; i++) {
    const m = t.match(RE[i]); if (!m) continue; let d, s;
    if (i === 0) { d = hari(th(m[3]), +m[2], +m[1]); s = hari(th(m[6]), +m[5], +m[4]); }
    else if (i === 1) { const y = th(m[5]); d = hari(+m[2] > +m[4] ? y - 1 : y, +m[2], +m[1]); s = hari(y, +m[4], +m[3]); }
    else if (i === 2) { d = hari(th(m[4]), +m[3], +m[1]); s = hari(th(m[4]), +m[3], +m[2]); }
    else if (i === 3) { d = hari(th(m[4]), BLN[m[3]], +m[1]); s = hari(th(m[4]), BLN[m[3]], +m[2]); }
    else if (i === 4) { const y = th(m[3]); d = hari(BLN[m[1]] > BLN[m[2]] ? y - 1 : y, BLN[m[1]], 1); s = hari(y, BLN[m[2]], akhir(y, BLN[m[2]])); }
    else { const y = th(m[2]); d = hari(y, BLN[m[1]], 1); s = hari(y, BLN[m[1]], akhir(y, BLN[m[1]])); }
    if (!d || !s || s < d) continue;
    // sewa berangsuran dengan rentang lebih dari 2 bulan = masa kontrak, sewa dan SC lebih dari setahun juga. Listrik lebih dari setengah tahun = salah ketik tahun. Bukan periode tagihan
    if (!semua && ms(s) - ms(d) > (a ? 62 : /LISTRIK/.test(t) ? 200 : /\bPL\b/.test(t) ? 4000 : 370) * DAY) continue;
    return { dari: d, sampai: s, i: m.index, n: m[0].length };
  }
  return null;
}
const isi = ket => { const p = periode(ket), a = angsuran(ket); return { jenis: jenis(ket), dari: p?.dari || '', sampai: p?.sampai || '', ke: a?.ke || 0, kali: a?.kali || 0 }; };
export const keyOf = x => `${flat(x.no)}|${x.dept || flat(x.toko)}|${x.jenis}`;
export const dariKartu = r => ({ no: r.data.no.trim(), dept: dept(r.data.dept)?.[1] || '', toko: r.data.toko || '', ...isi(r.data.ket), dpp: num(r.data.dpp), uang: r.data.uang || 'IDR', tgl: r.data.tgl, ket: r.data.ket.trim(), src: r.id });

/* ---------- pemeriksaan ---------- */
const bagian = j => j ? j.split('+') : [], beririsan = (a, b) => bagian(a).some(x => bagian(b).includes(x));
const overlap = (a, b) => a.dari && b.dari ? Math.max(0, (Math.min(ms(a.sampai), ms(b.sampai)) - Math.max(ms(a.dari), ms(b.dari))) / DAY + 1) : 0;
const lama = x => (ms(x.sampai) - ms(x.dari)) / DAY + 1;
const sebut = x => `${x.ket} (no ${x.no})`;
// Dua dept code dianggap satu toko bila vendor dan brand-nya sama persis di master pembagian brand
// (mis. 675 ARNOLD PALMER CIBUBUR JUNCTION dan 693 ARNOLD PALMER LIPPO ICON CIBUBUR: toko yang sama dengan nama baru)
export const satuToko = (a, b) => { if (a === b) return true; const x = M.SR?.[a], y = M.SR?.[b]; return !!(x && y && x.v && x.v === y.v && [...x.b].sort().join() === [...y.b].sort().join()); };
export const tanda = d => [d.no, d.dept, d.ket].map(flat).join('|'); // persetujuan "bukan dobel" gugur bila salah satunya diubah

// Hasil: dobel (harus disetujui), warn, akhir (tagihan terakhir), lalu (riwayat toko dan jenis yang sama), saran (periode lanjutan)
export function periksa(r, riwayat, rows) {
  const x = dariKartu(r), lain = [...riwayat.filter(h => h.src !== r.id), ...rows.filter(o => o.id !== r.id && !riwayat.some(h => h.src === o.id)).map(dariKartu)], dobel = [], warn = [], catat = riwayat.find(h => h.src === r.id);
  const lolos = catat && tanda(catat) === tanda(x); // sudah tercatat dan tidak diubah: sudah pernah diperiksa, yang ditahan cukup tagihan yang datang belakangan
  const no = flat(x.no), sama = no && !lolos ? riwayat.filter(h => h.src !== r.id && flat(h.no) === no) : []; // nomor kembar di daftar terbuka sudah ditangani issues()
  if (sama.length) dobel.push(`No invoice sudah tercatat: ${sebut(sama[0])}`);
  if (!x.dept || !x.jenis) return { dobel, warn, lalu: [], akhir: null, saran: '' };
  const lalu = lain.filter(h => satuToko(h.dept, x.dept) && beririsan(h.jenis, x.jenis)).sort((a, b) => (b.sampai || b.tgl || '').localeCompare(a.sampai || a.tgl || '') || b.ke - a.ke), beda = lalu.filter(h => flat(h.no) !== no);
  const per = !lolos && beda.find(h => { const o = overlap(x, h); return o > 3 || (o > 0 && o >= Math.min(lama(x), lama(h))); });
  if (per) dobel.push(`Periode ${rentang(x.dari, x.sampai)} sudah pernah ditagih: ${sebut(per)}`);
  // periode diganti dari hasil baca: periode yang tertulis di invoice tetap dicek, supaya tagihan dobel tidak tertutup oleh periode otomatis
  const b = r.data.baca, pb = !lolos && b?.dari && (b.dari !== x.dari || b.sampai !== x.sampai) && beda.find(h => { const o = overlap(b, h); return o > 3 || (o > 0 && o >= Math.min(lama(b), lama(h))); });
  if (pb && pb !== per) dobel.push(`Periode yang tertulis di invoice (${rentang(b.dari, b.sampai)}) sudah pernah ditagih: ${sebut(pb)}`);
  const ang = x.ke && !lolos ? beda.find(h => h.ke === x.ke && h.kali === x.kali && h !== per) : null; if (ang) dobel.push(`Angsuran ${x.ke}/${x.kali} sudah pernah ditagih: ${sebut(ang)}`);

  const akhir = beda[0] || null; let saran = '';
  if (akhir && !dobel.length) {
    const lanjut = x.ke && akhir.kali === x.kali && x.ke === akhir.ke + 1;
    if (x.dari && akhir.sampai) {
      const jeda = Math.round((ms(x.dari) - ms(akhir.sampai)) / DAY) - 1;
      if (jeda > 95) warn.push(`Tagihan terakhir di database hanya sampai ${tgl(akhir.sampai)}. Database mungkin belum lengkap, cek manual`);
      else if (jeda > 3) warn.push(`Ada jeda ${jeda} hari dari tagihan terakhir (sampai ${tgl(akhir.sampai)}), pastikan tidak ada periode yang terlewat`);
      else if (x.sampai < akhir.dari) warn.push(`Periode ini lebih lama dari tagihan terakhir (${rentang(akhir.dari, akhir.sampai)}) dan tidak ada di database, pastikan belum pernah dibayar`);
    }
    if (x.ke && akhir.ke && akhir.kali === x.kali && x.ke > akhir.ke + 1) warn.push(`Angsuran loncat dari ${akhir.ke}/${akhir.kali} ke ${x.ke}/${x.kali}`);
    if (!x.dari && lanjut && akhir.sampai) saran = lanjutan(akhir);
    // sewa, SC, dan PL biasanya tetap tiap bulan. Dibandingkan per invoice karena satu invoice bisa berisi beberapa jenis
    if (!/LISTRIK|REVENUE/.test(x.jenis)) {
      const g = beda.filter(h => flat(h.no) === flat(akhir.no) && (h.uang || 'IDR') === x.uang), jj = [...new Set(g.flatMap(h => bagian(h.jenis)))].sort().join('+'), t = r2(g.reduce((a, h) => a + h.dpp, 0));
      if (g.length && jj === x.jenis && Math.abs(t - x.dpp) > 10) warn.push(`DPP berbeda dari tagihan terakhir: ${uang(t, x.uang)} menjadi ${uang(x.dpp, x.uang)}`);
    }
  }
  return { dobel, warn, lalu: beda, akhir, saran };
}
// Periode berikutnya: kalau periode terakhir pas sekian bulan (01-31/12, 16/12-15/01), lanjut sekian bulan; kalau tidak (siklus 4 minggu), lanjut dengan jumlah hari yang sama
const tambahBulan = (t, n) => { const a = new Date(t), y = a.getUTCFullYear(), m = a.getUTCMonth() + n, d = a.getUTCDate(); return d === 1 ? Date.UTC(y, m, 0) : Date.UTC(y, m, Math.min(d, akhir(y, m + 1))) - DAY; };
function lanjutan(h, obj) {
  const a = ms(h.sampai) + DAY, n = Math.max(1, Math.round(lama(h) / 30.4)), bulanan = iso(tambahBulan(ms(h.dari), n)) === h.sampai;
  const end = bulanan ? tambahBulan(a, n) : a + (lama(h) - 1) * DAY;
  return obj ? { dari: iso(a), sampai: iso(end) } : rentang(iso(a), iso(end));
}
// Periode otomatis: bila toko dan jenis tagihan ini sudah ada di database (atau di daftar yang terbuka), periode = lanjutan tagihan terakhir.
// Bila belum ada, deskripsi tetap memakai periode hasil baca invoice. Hasil baca disimpan di data.baca, data.oto = no invoice acuan
export function isiOtomatis(r, riwayat, rows) {
  const d = r.data, now = periode(d.ket, true), baca = d.baca !== undefined ? d.baca : now ? { dari: now.dari, sampai: now.sampai } : null;
  const asli = !d.oto ? d.ket : baca ? gantiPeriode(d.ket, baca.dari, baca.sampai) : hapusPeriode(d.ket); // deskripsi dengan periode hasil baca
  const x = dariKartu({ id: r.id, data: { ...d, ket: asli } }); if (!x.dept || !x.jenis) return { baca, oto: '', ket: asli };
  const no = flat(x.no), toko = [...riwayat.filter(h => h.src !== r.id), ...rows.filter(o => o.id !== r.id && !riwayat.some(h => h.src === o.id)).map(dariKartu)]
    .filter(h => satuToko(h.dept, x.dept) && beririsan(h.jenis, x.jenis) && h.sampai).sort((a, b) => b.sampai.localeCompare(a.sampai));
  // invoice yang sama sudah tercatat: periodenya ikut catatan itu (tanda dobel tetap muncul dari periksa)
  const sm = no && toko.find(h => flat(h.no) === no);
  if (sm) return { baca, oto: sm.no, otoSama: true, ket: gantiPeriode(asli, sm.dari, sm.sampai) };
  const h = toko.find(h => flat(h.no) !== no);
  if (!h) return { baca, oto: '', ket: asli };
  const l = lanjutan(h, true), sama = baca && baca.dari === l.dari && baca.sampai === l.sampai, jauh = (t, n) => t && Math.abs(ms(l.dari) - ms(t)) > n * DAY;
  // database tertinggal (tagihan terakhir sudah lama) atau periode di invoice jauh dari lanjutan: jangan ditebak, pakai hasil baca. Peringatan jeda muncul dari periksa()
  if (jauh(baca?.dari, 95) || (d.tgl && ms(l.dari) < ms(d.tgl) - 100 * DAY)) return { baca, oto: '', ket: asli };
  return { baca, oto: sama ? '' : h.no, otoSama: false, ket: gantiPeriode(asli, l.dari, l.sampai) };
}
export function hapusPeriode(ket) {
  const p = periode(ket, true); return p ? (ket.slice(0, p.i) + ket.slice(p.i + p.n)).replace(/\s+-SR /, '-SR ').replace(/\s{2,}/g, ' ').trim() : ket;
}
// Sisipkan periode setelah nomor angsuran: RENT (13/30)-SR ... menjadi RENT (13/30) 15/12/26-14/01/27-SR ...
// Isian periode di kartu: satu ujung diubah, ujung lain menyesuaikan. Panjang periode dipertahankan, atau sebulan bila belum ada periode
export function aturPeriode(lama, k, v) {
  const sebulan = (t, arah) => { const d = new Date(ms(t)); return iso(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + arah, d.getUTCDate()) - arah * DAY); };
  if (!lama) return k === 'dari' ? { dari: v, sampai: sebulan(v, 1) } : { dari: sebulan(v, -1), sampai: v };
  const x = { ...lama, [k]: v }, n = ms(lama.sampai) - ms(lama.dari);
  if (x.sampai < x.dari) { if (k === 'dari') x.sampai = iso(ms(v) + n); else x.dari = iso(ms(v) - n); }
  return { dari: x.dari, sampai: x.sampai };
}
// Tulis periode baru di deskripsi: ganti yang lama, atau sisipkan setelah angsuran / sebelum -SR
export function gantiPeriode(ket, dari, sampai) {
  const p = periode(ket, true), txt = rentang(dari, sampai), a = angsuran(ket);
  if (p) return ket.slice(0, p.i) + txt + ket.slice(p.i + p.n);
  if (a) return ket.replace(a.teks, `${a.teks} ${txt}`);
  return (/-SR /.test(ket) ? ket.replace(/\s*-SR /, ` ${txt}-SR `) : `${ket} ${txt}`).trim();
}
export const pasangPeriode = (ket, p) => { const a = angsuran(ket); return a ? ket.replace(a.teks, `${a.teks} ${p}`) : ket; };

/* ---------- baca file UPLOAD SHOWROOM ---------- */
export function bacaRiwayat(sheets) {
  const out = new Map(), dobel = [], asing = new Set(), hafal = new Map(); let baris = 0;
  // baris listrik punya dept code, jadi singkatan toko (MET MALL, PAKUWON) dipelajari dari sana untuk baris sewa, SC, dan PL yang dept-nya 000
  const semua = sheets.map(([nama, rows]) => [nama, barisan(rows)]);
  for (const [, rows] of semua) for (const r of rows) {
    const c = r?.dept; if (!/^[1-9]\d\d$/.test(c || '')) continue;
    for (const k of new Set([ringkas(r.ket), ringkas(r.det)])) if (k.length > 3) { const n = hafal.get(k) || {}; n[c] = (n[c] || 0) + 1; hafal.set(k, n); }
  }
  const ingat = (...t) => { for (const x of t) { const n = Object.entries(hafal.get(ringkas(x)) || {}).sort((a, b) => b[1] - a[1]); if (n.length && (n.length < 2 || n[0][1] > 2 * n[1][1])) return dept.list.find(d => d[1] === n[0][0]); } };
  for (const [nama, rows] of semua) {
    let blok = null; const lokal = new Map(), bloks = [];
    rows.forEach((r, i) => {
      if (!r) { blok = null; return; }
      baris++; if (!blok || blok.no !== r.no) bloks.push(blok = { no: r.no, baris: i + 1, isi: [] });
      blok.isi.push({ ...r, det: r.det.replace(/^[A-Z]\s*-\s*/, ''), awal: r.det.match(/^([A-Z])\s*-/)?.[1] || '' });
    });
    for (const b of bloks) {
      const g = new Map();
      for (const x of b.isi) {
        const d = isi(x.det), k = isi(x.ket), j = d.jenis || k.jenis; if (!j) continue;
        const p = d.dari ? d : k, a = d.ke ? d : k, q = g.get(j);
        if (q) { q.dpp = r2(q.dpp + x.dpp); q.awal += x.awal; if (!q.dept && x.dept !== '000') q.dept = x.dept; if (!q.dari && p.dari) { q.dari = p.dari; q.sampai = p.sampai; } }
        else g.set(j, { no: b.no, dept: x.dept !== '000' ? x.dept : '', toko: x.toko, jenis: j, dari: p.dari, sampai: p.sampai, ke: a.ke, kali: a.kali, dpp: x.dpp, uang: x.uang, tgl: x.tgl, ket: x.det || x.ket, src: '', awal: x.awal, teks: `${x.ket}\n${x.toko}` });
      }
      for (const { awal, teks, ...x } of g.values()) {
        if (!x.dept) { const c = ingat(x.ket, teks.split('\n')[0]) || tokoDari(teks, awal); x.dept = c?.[1] || ''; if (!c) asing.add(x.ket); }
        x.toko = [...dept.list].find(d => d[1] === x.dept)?.[2] || x.toko || '';
        const k = keyOf(x), ada = lokal.get(k);
        if (!ada) { lokal.set(k, { x, baris: b.baris }); continue; }
        if (ada.x.ket === x.ket && Math.abs(ada.x.dpp - x.dpp) < 1) dobel.push(`Sheet ${nama} baris ${ada.baris} dan ${b.baris}: ${sebut(x)}`); else ada.x.dpp = r2(ada.x.dpp + x.dpp);
      }
    }
    for (const [k, { x }] of lokal) if (!out.has(k)) out.set(k, x);
  }
  return { data: [...out.values()], dobel, asing: [...asing], baris };
}
const tanggal = v => typeof v === 'number' ? iso(Math.round((v - 25569) * DAY)) : /^\d{1,2}\/\d{1,2}\/\d{4}/.test(v) ? hari(+v.split('/')[2].slice(0, 4), +v.split('/')[1], +v.split('/')[0]) || '' : '';
const teks = v => String(v ?? '').trim();
// Ubah baris sheet jadi { no, toko, tgl, ket, det, dpp, uang, dept }, atau null kalau bukan baris tagihan.
// Dua bentuk file: format upload Odoo (ada kolom STANDARD, posisi kolom tetap) dan format rekap yang kolomnya dikenali dari judul header
// (NAMA SHOWROOM, TANGGAL, NO INVOICE, DESCRIPTION INVOICE, DISTRIBUTION INVOICE, AMOUNT, Dept Code)
function barisan(rows) {
  const H = { no: /^NO\.? INVOICE$/, toko: /^NAMA SHOWROOM$/, tgl: /^TANGGAL|^TGL/, ket: /^DESCRIPTION INVOICE$|^DESKRIPSI/, det: /^DISTRIBUTION INVOICE$/, dpp: /^AMOUNT$|^DPP$/, uang: /^CURRENCY$|^MATA UANG$/, dept: /^DEPT\.? CODE$/ };
  let kol = null;
  return rows.map(r => {
    const o = [1, 0].find(o => teks(r[o]).toUpperCase() === 'STANDARD');
    if (o != null) {
      const no = teks(r[4 + o]), dpp = Number(r[9 + o]); if (!no || !Number.isFinite(dpp)) return null;
      return { no, toko: o ? teks(r[0]) : '', tgl: tanggal(r[3 + o]), ket: teks(r[5 + o]), det: teks(r[7 + o]), dpp, uang: /^[A-Z]{3}$/.test(teks(r[8 + o])) ? teks(r[8 + o]) : 'IDR', dept: teks(r[12 + o]).padStart(3, '0') };
    }
    const up = r.map(v => teks(v).toUpperCase().replace(/\s+/g, ' '));
    if (up.some(v => H.no.test(v)) && up.some(v => H.dpp.test(v))) { kol = {}; for (const [k, re] of Object.entries(H)) { const j = up.findIndex(v => re.test(v)); if (j >= 0) kol[k] = j; } return null; }
    if (!kol || kol.ket == null) return null;
    const g = k => kol[k] == null ? null : r[kol[k]], no = teks(g('no')), dpp = Number(g('dpp'));
    if (!no || !Number.isFinite(dpp) || g('dpp') === null || g('dpp') === '') return null;
    const u = teks(g('uang')).toUpperCase(), dp = teks(g('dept'));
    return { no, toko: teks(g('toko')), tgl: tanggal(g('tgl')), ket: teks(g('ket')), det: teks(g('det')), dpp, uang: /^[A-Z]{3}$/.test(u) ? u : 'IDR', dept: /^\d{1,3}$/.test(dp) ? dp.padStart(3, '0') : '' };
  });
}
// Sisakan nama toko dan kode brand saja: buang jenis tagihan, angsuran, tanggal, dan bulan
function ringkas(s) {
  return String(s ?? '').toUpperCase().replace(/^[A-Z]\s*-\s*/, '').replace(/\(.*?\)/g, ' ').replace(/VALINO LADIES/g, 'VD').replace(new RegExp(`\\b${B}\\b`, 'g'), ' ').replace(/\b\d{1,2}\s*\/[\d\s\/]*\d\b|\b(19|20)\d\d\b/g, ' ')
    .replace(/\b(LISTRIK|RENTAL|RENT|SC|PL|ADM|RETRIBUSI|KEKURANGAN|REVENUE|SHARING|PERIODE|PERPANJANGAN|PER|SR|SHOWROOM|INSTALL?MENT|TAHAP|EXP|II?)\b/g, ' ').replace(/[^A-Z0-9]+/g, ' ').split(' ').filter(w => w && !/^\d{1,2}$/.test(w)).join(' ');
}
export function tokoDari(teks, awal) {
  const t = teks.toUpperCase(), b = [];
  if (/P/.test(awal) || /\bAP\b|ARNOLD/.test(t)) b.push('790'); if (/V/.test(awal) || /\bVL\b|VALINO/.test(t)) b.push('787'); if (/D/.test(awal) || /\bVD\b/.test(t)) b.push('1270');
  return showroom(teks, b);
}

export function invalidRiwayat(a) {
  const s = (v, n) => typeof v === 'string' && v.length <= n, tg = v => v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v);
  return !Array.isArray(a) || !a.length || a.length > 20000 || !a.every(x => x && s(x.no, 80) && x.no && s(x.dept, 3) && s(x.toko, 200) && s(x.jenis, 80) && tg(x.dari) && tg(x.sampai) && Number.isInteger(x.ke) && Number.isInteger(x.kali) && Number.isFinite(x.dpp) && (x.uang === undefined || /^[A-Z]{3}$/.test(x.uang)) && s(x.tgl, 10) && s(x.ket, 400) && s(x.src, 60));
}
