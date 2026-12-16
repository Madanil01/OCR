// Mengubah hasil OCR (daftar baris teks + posisi) menjadi isian form. Murni aturan dan master data, tanpa AI.
import { dept, matchVendor, vendors, words } from './master.js';

const BULAN = { jan: 1, feb: 2, mar: 3, apr: 4, mei: 5, may: 5, jun: 6, jul: 7, agu: 8, agt: 8, ags: 8, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, des: 12, dec: 12 };
const p2 = n => String(n).padStart(2, '0'), r2 = n => Math.round(n * 100) / 100;
const iso = d => `${d.y}-${p2(d.m)}-${p2(d.d)}`;
const lastDay = (y, m) => new Date(y, m, 0).getDate();
const flat = s => String(s).toUpperCase().replace(/[^A-Z0-9]/g, '');

/* ---------- tanggal ---------- */
function dates(s) {
  const out = [], year = y => +y < 100 ? 2000 + +y : +y;
  const add = (i, d, m, y) => { d = +d; m = +m; y = year(y); if (m >= 1 && m <= 12 && d >= 1 && d <= lastDay(y, m) && y > 2015 && y < 2045) out.push({ i, d, m, y }); };
  for (const m of s.matchAll(/(\d{1,2})[\s.\-\/]{0,3}([A-Za-z]{3,10})[\s.,\-\/]{0,3}(20\d{2}|\d{2}(?!\d))/g)) add(m.index, m[1], BULAN[m[2].slice(0, 3).toLowerCase()], m[3]);
  for (const m of s.matchAll(/(?<![\w\/.\-])(\d{1,2})[\/.\-](\d{1,2})[\/.\-](20\d{2}|\d{2})(?!\d)/g)) add(m.index, m[1], m[2], m[3]);
  for (const m of s.matchAll(/(?<!\d)(20\d{2})-(\d{2})-(\d{2})(?!\d)/g)) add(m.index, m[3], m[2], m[1]);
  return out.sort((a, b) => a.i - b.i);
}
const tgl = (d, withMonth = true) => p2(d.d) + (withMonth ? `/${p2(d.m)}/${p2(d.y % 100)}` : '');
const range = (a, b) => tgl(a, a.m !== b.m || a.y !== b.y) + '-' + tgl(b);
function period(text) {
  const ds = dates(text);
  for (let i = 1; i < ds.length; i++) if (/^[^a-z]*[A-Za-z]*[\s\d.,\/]*(-|–|s\/?d|to|sampai|until)/i.test(text.slice(ds[i - 1].i, ds[i].i).replace(/^\d+[\s\/.\-]*\w+[\s\/.\-]*\d+/, '')) && iso(ds[i]) > iso(ds[i - 1])) return range(ds[i - 1], ds[i]);
  const s = text.match(/(?<!\d)(\d{1,2})\s*(?:-|–|s\/?d)\s*(\d{1,2})[\s\/.\-]*([A-Za-z]{3,10}|\d{1,2})[\s\/.\-]*(20\d{2}|\d{2})(?!\d)/);
  if (s) { const m = +s[3] || BULAN[s[3].slice(0, 3).toLowerCase()]; if (m >= 1 && m <= 12 && +s[1] < +s[2] && +s[2] <= 31) return `${p2(s[1])}-${p2(s[2])}/${p2(m)}/${s[4].slice(-2)}`; }
  for (const m of text.matchAll(/(?<!\d\s?)(?<![A-Za-z])([A-Za-z]{3,10})[\s.,'\-]*(20\d{2})(?!\d)/g)) { const b = BULAN[m[1].slice(0, 3).toLowerCase()]; if (b) return `01-${lastDay(+m[2], b)}/${p2(b)}/${m[2].slice(-2)}`; }
  return '';
}

/* ---------- nominal ---------- */
function amounts(s) {
  const out = [];
  for (const m of s.matchAll(/(?<![\d\/A-Za-z])\d{1,3}(?:\s?[.,]\s?\d{3})+(?:[.,]\d{1,2})?(?![\d\/])/g)) {
    const t = m[0].replace(/\s/g, ''), c = t.match(/^(.*\d{3})[.,](\d{1,2})$/);
    out.push(+((c ? c[1] : t).replace(/[.,]/g, '') + (c ? '.' + c[2] : '')));
  }
  return out;
}
// Cari DPP, PPN, total yang hitungannya saling cocok. Lebih tahan salah baca posisi daripada menebak dari label.
function money(lines) {
  const list = lines.flatMap(l => amounts(l.text)), set = [...new Set(list)].filter(v => v >= 500).sort((a, b) => b - a);
  const met = lines.some(l => /mat[ea]r?ai|meterai|stamp/i.test(l.text)) && /10[.,]\s?000/.test(lines.map(l => l.text).join(' ')), MT = met ? [10000, 0] : [0, 10000];
  const tax = (dpp, ppn) => Math.abs(ppn / dpp - .11) < .0006 || Math.abs(ppn / dpp - .011) < .0001;
  const ok = (a, b) => Math.abs(a - b) <= 1.01;
  for (const total of set) for (const dpp of set) if (dpp < total) for (const m of MT) {
    const ppn = set.find(v => v < dpp && ok(dpp + v + m, total) && tax(dpp, v));
    if (ppn) return { dpp, ppn, meterai: m, total, ragu: [] };
  }
  // dua dari tiga angka terbaca: angka ketiga dihitung dan ditandai
  for (const total of set) for (const dpp of set) if (dpp < total) for (const m of MT) { const v = r2(total - dpp - m); if (v > 0 && tax(dpp, v)) return { dpp, ppn: v, meterai: m, total, ragu: [['ppn', 'PPN tidak terbaca, dihitung dari total - DPP']] }; }
  for (const dpp of set) for (const ppn of set) if (tax(dpp, ppn)) { const m = met ? 10000 : 0; return { dpp, ppn, meterai: m, total: r2(dpp + ppn + m), ragu: [['total', 'Total tidak terbaca, dihitung dari DPP + PPN']] }; }
  for (const total of set) for (const ppn of set) if (ppn < total) for (const m of MT) { const v = r2(total - ppn - m); if (v > 0 && tax(v, ppn)) return { dpp: v, ppn, meterai: m, total, ragu: [['dpp', 'DPP tidak terbaca, dihitung dari total - PPN']] }; }
  // tanpa PPN: ambil angka yang muncul berulang (subtotal = total) atau yang terbesar
  const total = set.find(v => list.filter(x => x === v).length > 1) || set[0] || 0, m = met && total > 10000 ? 10000 : 0;
  return { dpp: r2(total - m), ppn: 0, meterai: m, total, ragu: total ? [['dpp', 'PPN tidak ditemukan, cek nominalnya']] : [] };
}

/* ---------- teks berlabel ---------- */
// Isi di kanan label: sisa teks di baris yang sama, atau potongan lain yang sejajar
function beside(lines, re, good) {
  for (const l of lines) {
    const m = l.text.match(re); if (!m) continue;
    const rest = l.text.slice(m.index + m[0].length).replace(/^[\s:.;=]+/, '').trim(); if (good(rest)) return rest;
    const near = lines.filter(o => o !== l && o.x0 > l.x0 && Math.abs(o.y - l.y) < 1.3 * Math.max(l.h, o.h)).sort((a, b) => Math.abs(a.y - l.y) - Math.abs(b.y - l.y));
    for (const o of near) { const t = o.text.replace(/^[\s:.;=]+/, '').trim(); if (good(t)) return t; }
  }
  return '';
}
const goodNo = s => s.length >= 5 && s.length <= 45 && (s.match(/\d/g) || []).length >= 3 && !dates(s).some(d => d.i === 0) && !/npwp|halaman|page|\bRT\b|telp|@/i.test(s) && !/^\d[\d\s.]*$/.test(s.replace(/[-\/]/g, 'x'));
function invoiceNo(lines) {
  const v = beside(lines, /(?:no(?:mor|\.)?\s*(?:invoice|inv|tagihan|kwitansi)\b|invoice\s*(?:no|number|#)|\bnom[oe]r\b)\.?/i, goodNo);
  if (v) return v.replace(/\s+/g, ' ');
  let best = ['', 0];
  for (const l of lines) for (const w of l.text.split(/[\s:]+/)) {
    if (!goodNo(w) || !/[A-Z]/i.test(w)) continue;
    const s = (w.match(/\d/g).length) + (/INV|\/(?:20)?2\d|KW/i.test(w) ? 6 : 0) + (/20\d\d/.test(w) ? 3 : 0) - (/a\/c|unit|rek|virtual/i.test(l.text) ? 20 : 0);
    if (s > best[1]) best = [w, s];
  }
  return best[0];
}

/* ---------- pencocokan kata, toleran satu huruf salah ---------- */
function near(a, b) {
  if (a === b) return true; if (a.length < 5 || /\d/.test(a) || Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, e = 0;
  while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; continue; } if (++e > 1) return false; if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; } }
  return e + (a.length - i) + (b.length - j) <= 1;
}
const OWN = /BINA\s*BUSANA|INTERNUSA/i;
function supplier(lines, jenis) {
  let best = [0, ''];
  for (const l of lines) {
    if (OWN.test(l.text)) continue;
    const L = flat(l.text), ws = words(l.text), pt = /\b(PT|CV)\b|^\W*PT/i.test(l.text) ? .4 : 0;
    for (const [name] of vendors) {
      const core = words(name), c = core.join(''); if (c.length < 6 || OWN.test(name) || !core.length) continue;
      let s = 0;
      if (L.includes(c)) s = 1 + c.length / 60;
      else if (core.length > 1) { const hit = core.filter(w => ws.some(x => near(w, x))).length; if (hit / core.length >= .75 && hit > 1) s = hit / core.length * .9 + c.length / 60; }
      if (s && s + pt > best[0]) best = [s + pt, name];
    }
  }
  if (best[1]) { const same = matchVendor(words(best[1]).join(' '), jenis); return { nama: same[0] || best[1], mirip: same.slice(1) }; }
  const pt = lines.find(l => /\b(PT|CV)\b\.?\s*[A-Z]/i.test(l.text) && !OWN.test(l.text));
  return { nama: pt ? pt.text.replace(/^.*?(?=\b(PT|CV)\b)/i, '').trim() : '', mirip: [] };
}

const ALIAS = [[/\bT\s?2\s?E\b/gi, ' TERMINAL 2E '], [/\bKOKAS\b/gi, ' KOTA KASABLANKA '], [/\bTSM\b/gi, ' TRANS STUDIO MALL TSM '], [/\bPIM\s?([12])\b/gi, ' PONDOK INDAH MALL ']];
const BRAND = ['ARNOLD', 'PALMER', 'VALINO', 'POP', 'UP', 'FO', 'MAL', 'MALL', 'PLAZA', 'SHOWROOM'];
function showroom(text, brands) {
  for (const [re, to] of ALIAS) text = text.replace(re, to);
  const ws = new Set(words(text)), arr = [...ws], F = flat(text); let best = [0, null];
  for (const d of dept.list) {
    if (d[3] || +d[1] < 200) continue;
    const core = words(d[2]).filter(w => !BRAND.includes(w) && !/^(LT|\d|[A-Z]\d*)$/.test(w)); if (!core.length) continue;
    const hit = core.filter(w => ws.has(w) || arr.some(x => near(w, x)) || (w.length > 5 && F.includes(w))); if (hit.length < core.length) continue;
    let s = core.join('').length; if (core.length === 1 && s < 5) continue;
    const ap = /ARNOLD PALMER/.test(d[2]), vl = /VALINO/.test(d[2]);
    if (ap && brands.includes('790')) s += 4; if (vl && (brands.includes('787') || brands.includes('1270'))) s += 3;
    if ((ap && brands.length && !brands.includes('790')) || (vl && brands.length && brands.every(b => b === '790'))) s -= 4;
    if (s > best[0]) best = [s, d];
  }
  return best[1];
}

/* ---------- utama ---------- */
export function parseInvoice(lines) {
  const all = lines.map(l => l.text).join('\n'), ragu = [];
  // isi tabel tagihan saja, supaya kalimat sanksi "utilitas listrik/air" tidak dianggap jenis tagihan
  const a = lines.find(l => /deskripsi|description|keterangan|uraian/i.test(l.text)), z = lines.find(l => (!a || l.y > a.y) && /terbilang|in words|grand total|ketentuan|bank account/i.test(l.text));
  const body = lines.filter(l => (!a || l.y >= a.y - l.h) && (!z || l.y <= z.y)).map(l => l.text).join('\n');
  const kind = t => /LISTRIK|ELECTRIC|UTILIT|KWH/.test(flat(t)) // tanpa spasi: OCR kadang memotong kata ? 'LISTRIK' : /rental|\brent\b|sewa|\blease|angsuran|instal+ment/i.test(t) ? 'RENT' : /service\s*charge|\bS\/?C\b/i.test(t) ? 'SC' : /promot|promosi|levy|\bP\/?L\b/i.test(t) ? 'PL' : '';
  const jenis = kind(body) || 'LAIN';
  if ((/service\s*charge/i.test(body) && /promot|promosi|levy/i.test(body)) || (jenis === 'RENT' && /service\s*charge/i.test(body))) ragu.push(['ket', 'Invoice ini sepertinya gabungan beberapa jenis tagihan']);

  const brand = [];
  if (/ARNOLD|PALMER/i.test(all)) brand.push('790'); if (/VALINO/i.test(all)) brand.push('787'); if (/VALINO\s*LADIES/i.test(all)) brand.push('1270'); if (/KENT\s*&?\s*CREW/i.test(all)) brand.push('788');
  // alamat perusahaan sendiri jangan ikut menentukan lokasi toko
  const loc = lines.filter(l => !/JL\.?\s|JALAN|KAWASAN|JATINEGARA|KEMAYORAN/i.test(l.text) || /KANTOR MANAJ/i.test(l.text)).map(l => l.text).join('\n');
  const d = showroom(loc, brand), toko = d ? d[2].replace(/^(ARNOLD PALMER|VALINO)\s+/, '') : '';

  const m = money(lines); ragu.push(...m.ragu);
  // tanggal tunggal (bukan periode): yang paling awal = tanggal invoice, yang paling akhir = jatuh tempo
  const single = lines.filter(l => !/period|masa\b/i.test(l.text)).map(l => ({ l, ds: dates(l.text) })).filter(x => x.ds.length === 1 && !(a && z && x.l.y > a.y + x.l.h && x.l.y < z.y)).map(x => ({ t: iso(x.ds[0]), x: x.l.text }));
  const hasDue = /jatuh\s*temp|due\s*dat|[o0]ue\s*dat/i.test(all), t = [...new Set(single.map(s => s.t))].sort();
  const day = t[0] || '', due = hasDue ? t.filter(x => x > day && new Date(x) - new Date(day) < 150 * 864e5).at(-1) || '' : ''; // jatuh tempo wajar: paling lama 5 bulan
  if (hasDue && !due) ragu.push(['due', 'Jatuh tempo tidak terbaca']);

  const ang = body.match(/(?:angsuran|instal+ment|cicilan|tahap|\()\D{0,12}?(\d{1,2})\s*\/\s*(\d{2,3})\s*\)?/i), per = period(body.replace(/\n/g, '  '));
  const tags = [brand.includes('790') && 'AP', brand.includes('787') && 'VL'].filter(Boolean).join('/');
  const ket = jenis === 'LAIN' ? '' : [jenis, ang && jenis === 'RENT' ? `(${ang[1]}/${ang[2]})` : '', per].filter(Boolean).join(' ') + (toko ? `-SR ${toko}` : '') + (tags ? ' ' + tags : '');
  if (jenis !== 'LAIN' && !per) ragu.push(['ket', 'Periode tidak tertulis di invoice, tambahkan di deskripsi bila perlu']);

  const s = supplier(lines, jenis), cust = lines.find(l => OWN.test(l.text));
  const taxLine = lines.filter(l => /pph|income\s*tax|pot?ongan/i.test(l.text)).map(l => l.text).join(' '), rate = taxLine.match(/(\d{1,2}(?:[.,]\d+)?)\s*%/);
  const pj = /4\s*(?:ayat|\(|art|pasal)?\s*\(?\s*2/i.test(taxLine) ? '4 ayat 2' : /\b23\b/.test(taxLine) ? '23' : /\b21\b/.test(taxLine) ? '21' : '';
  const note = [];
  if (pj) note.push(`Dokumen meminta potong PPh ${pj}${rate ? ' tarif ' + rate[1] + '%' : ''}`);
  if (/reimburs/i.test(all)) note.push('Reimbursement' + (/tidak\s*akan\s*dikenakan|tidak\s*perlu\s*dibayar/i.test(all) ? ', dokumen menyatakan tidak perlu dibayar' : ''));
  if (s.mirip.length) note.push('Kontak mirip: ' + s.mirip.join(' / '));

  return {
    no: invoiceNo(lines), tgl: day, due, supplier: s.nama, customer: cust ? cust.text.replace(/^.*?:\s*/, '').replace(/\(.*$/, '').trim() : '',
    dpp: m.dpp, ppn: m.ppn, meterai: m.meterai, total: m.total, jenis, ket, toko, dept: d ? String(d[0]) : '', brand,
    pph: { jenis: pj, tarif: rate ? +rate[1].replace(',', '.') : pj === '4 ayat 2' ? 10 : 0 }, catatan: note.join('. '), ragu,
  };
}
