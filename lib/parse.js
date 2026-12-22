// Mengubah hasil OCR (daftar baris teks + posisi) menjadi isian form. Murni aturan dan master data, tanpa AI.
import { M, brand as brandOf, dept, matchVendor, pattern, store, vendorName, vendors, words } from './master.js';

const BULAN = { jan: 1, feb: 2, mar: 3, apr: 4, mei: 5, may: 5, jun: 6, jul: 7, agu: 8, agt: 8, ags: 8, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, nop: 11, des: 12, dec: 12 };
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
  for (const m of s.matchAll(/(?<![A-Za-z])([A-Za-z]{3,9})\.?\s?(\d{1,2})(?:st|nd|rd|th)?\s?[,.]\s?(20\d{2})(?!\d)/g)) add(m.index, m[2], BULAN[m[1].slice(0, 3).toLowerCase()], m[3]); // December 1, 2026
  return out.sort((a, b) => a.i - b.i);
}
const tgl = d => `${p2(d.d)}/${p2(d.m)}/${p2(d.y % 100)}`;
const range = (a, b) => (a.y !== b.y ? tgl(a) : a.m !== b.m ? tgl(a).slice(0, 5) : p2(a.d)) + '-' + tgl(b); // 26/09-25/10/26, tahun awal ditulis hanya bila berbeda
export function period(text) {
  const ds = dates(text);
  for (let i = 1; i < ds.length; i++) if (/^[^a-z]*[A-Za-z]*[\s\d.,\/]*(-|–|s\/?d|to|sampai|until)/i.test(text.slice(ds[i - 1].i, ds[i].i).replace(/^\d+[\s\/.\-]*\w+[\s\/.\-]*\d+/, '')) && iso(ds[i]) > iso(ds[i - 1])) return range(ds[i - 1], ds[i]);
  // 30 Nop - 27 Dec 26: bulan ditulis di kedua tanggal, tahun hanya di belakang
  const b = text.match(/(?<!\d)(\d{1,2})[\s.\-]*([A-Za-z]{3,9})\.?\s*(?:-|–|s\/?d|to|sampai|until)\s*(\d{1,2})[\s.\-]*([A-Za-z]{3,9})\.?[\s.,'\-]*(20\d{2}|\d{2})(?!\d)/i);
  if (b) { const m1 = BULAN[b[2].slice(0, 3).toLowerCase()], m2 = BULAN[b[4].slice(0, 3).toLowerCase()], y = 2000 + +b[5].slice(-2);
    if (m1 && m2 && +b[1] <= lastDay(m1 > m2 ? y - 1 : y, m1) && +b[3] <= lastDay(y, m2)) return `${p2(b[1])}/${p2(m1)}/${String(m1 > m2 ? y - 1 : y).slice(-2)}-${p2(b[3])}/${p2(m2)}/${String(y).slice(-2)}`; }
  const s = text.match(/(?<!\d)(\d{1,2})\s*(?:-|–|s\/?d)\s*(\d{1,2})[\s\/.\-]*([A-Za-z]{3,10}|\d{1,2})[\s\/.\-]*(20\d{2}|\d{2})(?!\d)/);
  if (s) { const m = +s[3] || BULAN[s[3].slice(0, 3).toLowerCase()]; if (m >= 1 && m <= 12 && +s[1] < +s[2] && +s[2] <= 31) return `${p2(s[1])}-${p2(s[2])}/${p2(m)}/${s[4].slice(-2)}`; }
  // bulan-tahun saja: "Angsuran bulan November 2026" lebih tepat daripada judul "Tagihan Bulan Desember 2026" (bulan penagihan)
  let best = null;
  for (const m of text.matchAll(/(?<!\d\s?)(?<![A-Za-z])([A-Za-z]{3,10})[\s.,'\-]*(20\d{2})(?!\d)/g)) {
    const b = BULAN[m[1].slice(0, 3).toLowerCase()]; if (!b) continue;
    const pre = text.slice(0, m.index).split('\n').at(-1), skor = /angsuran|cicilan|period|pemakaian|usage|omzet|penjualan|sales|sewa|rent|revenue|sharing|untuk\s*bulan/i.test(pre) ? 2 : /tagihan|invoice|tanggal|tgl|cetak|jatuh/i.test(pre) ? 0 : 1;
    if (!best || skor > best.skor) best = { skor, v: `01-${lastDay(+m[2], b)}/${p2(b)}/${m[2].slice(-2)}` };
  }
  if (best) return best.v;
  return '';
}

/* ---------- nominal ---------- */
function amounts(s, usd) {
  const out = [];
  if (usd) for (const m of s.matchAll(/(?<![\d\/A-Za-z.,])\d{1,3}\.\d{2}(?![\d\/.,])/g)) out.push(+m[0]); // USD di bawah seribu: 250.00
  for (const m of s.matchAll(/(?<![\d\/A-Za-z])\d{1,3}(?:\s?[.,]\s?\d{3})+(?:[.,]\d{1,2})?(?![\d\/])/g)) {
    const t = m[0].replace(/\s/g, ''), c = t.match(/^(.*\d{3})[.,](\d{1,2})$/);
    out.push(+((c ? c[1] : t).replace(/[.,]/g, '') + (c ? '.' + c[2] : '')));
  }
  return out;
}
// Cari DPP, PPN, total yang hitungannya saling cocok. Lebih tahan salah baca posisi daripada menebak dari label.
function money(lines, usd) {
  const list = lines.flatMap(l => amounts(l.text, usd)), set = [...new Set(list)].filter(v => v >= (usd ? 1 : 500)).sort((a, b) => b - a);
  const met = lines.some(l => /mat[ea]r?ai|meterai|stamp/i.test(l.text)) && /10[.,]\s?000/.test(lines.map(l => l.text).join(' ')), MT = usd ? [0] : met ? [10000, 0] : [0, 10000];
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
  const total = set.find(v => list.filter(x => x === v).length > 1) || set[0] || 0, m = !usd && met && total > 10000 ? 10000 : 0;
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
const goodNo = s => s.length >= 5 && s.length <= 45 && (s.match(/\d/g) || []).length >= 3 && !dates(s).some(d => d.i === 0) && !/npwp|halaman|page|\bRT\s*\d|telp|rek|account|faktur|@|^\W*(date|tanggal|tgl|due|jatuh)\b/i.test(s) && !/^\d[\d\s.]*$/.test(s.replace(/[-\/]/g, 'x'));
const digitNo = s => goodNo(s) || /^\d{6,14}$/.test(s); // nomor yang hanya angka diterima bila labelnya jelas
function invoiceNo(lines) {
  const v = beside(lines, /(?:\bno(?:mor|\.)?\s*(?:invoice|inv|tagihan|kwitansi)\b|invoice\s*(?:number|nomor|no|#))\.?/i, digitNo) || beside(lines, /\bnom[oe]r\b\.?/i, goodNo);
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
  if (a === b) return true; if (a.length < 6 || /\d/.test(a) || Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, e = 0;
  while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; continue; } if (++e > 1) return false; if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; } }
  return e + (a.length - i) + (b.length - j) <= 1;
}
const OWN = /BINA\s*BUSANA|INTERNUSA/i;
function supplier(lines, jenis, brands, main) {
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
  if (best[1]) { const same = matchVendor(words(best[1]).join(' '), jenis, brands, flat(lines.map(l => l.text).join(' ')), main); return { nama: same[0]?.[1] || best[1], mirip: same.slice(1).map(x => x[1]), seri: same.length > 1 && same[0][0] - same[1][0] < .02 }; }
  // nama kontak pendek seperti PLN harus sama persis dan berada di baris PT
  const short = vendors.find(([n]) => { const c = words(n); return c.length === 1 && c[0].length > 2 && c[0].length < 6 && lines.some(l => /\b(PT|CV)\b/i.test(l.text) && words(l.text).join(' ') === c[0]); });
  if (short) return { nama: short[0], mirip: [] };
  const pt = lines.find(l => /\b(PT|CV)\b\.?\s*[A-Z]/i.test(l.text) && !OWN.test(l.text));
  return { nama: pt ? pt.text.replace(/^.*?(?=\b(PT|CV)\b)/i, '').trim() : '', mirip: [] };
}

const ALIAS = [[/\bT\s?2\s?E\b/gi, ' TERMINAL 2E '], [/\bKOKAS\b/gi, ' KOTA KASABLANKA '], [/\bTSM\b/gi, ' TRANS STUDIO MALL TSM '], [/\bPIM\s?([12])\b/gi, ' PONDOK INDAH MALL ']];
const BRAND = ['ARNOLD', 'PALMER', 'VALINO', 'POP', 'UP', 'FO', 'MAL', 'MALL', 'PLAZA', 'SHOWROOM'];
export function showroom(text, brands) {
  for (const [re, to] of ALIAS) text = text.replace(re, to);
  const ws = new Set(words(text)), arr = [...ws], F = flat(text); let best = [0, null];
  for (const d of dept.list) {
    if (d[3] || +d[1] < 200) continue;
    const own = M.SR?.[d[1]]?.b; if (own && brands.length && !brands.some(b => own.includes(brandOf(b)?.[2]) || (b === '787' && own.includes('51')))) continue; // brand invoice tidak dijual di toko ini
    const core = words(d[2]).filter(w => !BRAND.includes(w) && !/^(LT|\d+|[A-Z]\d*)$/.test(w)); if (!core.length) continue;
    const hit = core.filter(w => ws.has(w) || arr.some(x => near(w, x)) || (w.length > 5 && F.includes(w))); if (hit.length < core.length && !(core.join('').length > 6 && F.includes(core.join('')))) continue; // DELI PARK = Delipark
    let s = core.join('').length; if (core.length === 1 && s < 5) continue;
    const ap = /ARNOLD PALMER/.test(d[2]), vl = /VALINO/.test(d[2]);
    if (ap && brands.includes('790')) s += 4; if (vl && (brands.includes('787') || brands.includes('1270'))) s += 3;
    if ((ap && brands.length && !brands.includes('790')) || (vl && brands.length && brands.every(b => b === '790'))) s -= 4;
    if (M.SR?.[d[1]]) s += 2; // toko aktif di master pembagian brand didahulukan
    if (s > best[0]) best = [s, d];
  }
  return best[1];
}

// Toko dari vendor, hanya bila di master tepat satu toko cocok dengan vendor dan brand di invoice
function storeOf(lines, jenis, brands) {
  if (jenis === 'LAIN') return null;
  const v = words(supplier(lines, jenis, brands).nama).join(); if (!v) return null;
  const ref = brands.map(b => brandOf(b)?.[2]), c = dept.list.filter(d => { const m = M.SR?.[d[1]]; return m && !d[3] && words(vendorName(m.v)).join() === v && ref.every(r => m.b.includes(r)); });
  return c.length === 1 ? c[0] : null;
}

/* ---------- utama ---------- */
export function parseInvoice(lines) {
  const all = lines.map(l => l.text).join('\n'), ragu = [];
  // isi tabel tagihan saja, supaya kalimat sanksi "utilitas listrik/air" tidak dianggap jenis tagihan
  const a = lines.find(l => /deskripsi|description|keterangan|uraian|particulars|rincian|^\W*item\b/i.test(l.text)), z = lines.find(l => (!a || l.y > a.y) && /terbilang|in words|grand total|ketentuan|bank account/i.test(l.text));
  const body = lines.filter(l => (!a || l.y >= a.y - l.h) && (!z || l.y <= z.y)).map(l => l.text).join('\n');
  const kind = t => /LISTRIK|ELECTRIC|UTILIT|KWH/.test(flat(t)) /* tanpa spasi: OCR kadang memotong kata */ ? 'LISTRIK' : /rental|\brent\b|sewa|\blease|angsuran|instal+ment|revenue\s*shar|bagi\s*hasil/i.test(t) ? 'RENT' : /service\s*charge|\bS\/?C\b/i.test(t) ? 'SC' : /promot|promosi|levy|\bP\/?L\b/i.test(t) ? 'PL' : '';
  const jenis = kind(body) || 'LAIN';
  const sc = /service\s*charge/i.test(body), pl = /promot|promosi|levy/i.test(body);
  const label = jenis === 'RENT' ? (/revenue\s*shar|bagi\s*hasil/i.test(body) ? 'REVENUE SHARING' : sc ? 'RENT/SC' : 'RENT') : jenis === 'SC' && pl ? 'SC & PL' : jenis;
  if ((sc && pl) || (jenis === 'RENT' && sc)) ragu.push(['ket', 'Invoice ini sepertinya gabungan beberapa jenis tagihan']);

  const brand = [];
  if (/ARNOLD|PALMER/i.test(all)) brand.push('790'); if (/VALINO/i.test(all)) brand.push('787'); if (/VALINO\s*LADIES/i.test(all)) brand.push('1270'); if (/KENT\s*&?\s*CREW/i.test(all)) brand.push('788');
  // alamat perusahaan sendiri jangan ikut menentukan lokasi toko
  const place = l => /KANTOR MANAJ/i.test(l.text) ? l.text : /KAWASAN|JATINEGARA|KEMAYORAN/i.test(l.text) ? '' : l.text.replace(/\b(JL|JLN|JALAN)\b.*$/i, '');
  // nama PT penerbit bisa mirip nama mall lain (Pakuwon Jati = Tunjungan Plaza), jadi dipakai hanya bila lokasi lain tidak ada
  let d = showroom(lines.filter(l => OWN.test(l.text) || !/\b(PT|CV)\b|^\W*PT[.\s]/i.test(l.text)).map(place).join('\n'), brand) || showroom(lines.map(place).join('\n'), brand), byVendor = d ? null : storeOf(lines, jenis, brand);
  if (byVendor) { d = byVendor; ragu.push(['dept', 'Lokasi tidak tertulis jelas, toko diambil dari vendor di master pembagian brand']); }
  const toko = d ? d[2] : '';

  // USD bila invoice menyebut USD atau $ dan tidak menyebut Rp/IDR
  const usd = /\bUSD\b|US\s?\$|\$\s?\d/i.test(all) && !/\bRp\.?\s?\d|\bIDR\b|rupiah/i.test(all);
  const m = money(lines, usd); ragu.push(...m.ragu);
  // tanggal tunggal (bukan periode): yang paling awal = tanggal invoice, yang paling akhir = jatuh tempo
  const single = lines.filter(l => !/period|masa\b/i.test(l.text)).map(l => ({ l, ds: dates(l.text) })).filter(x => x.ds.length === 1 && !(a && z && x.l.y > a.y + x.l.h && x.l.y < z.y)).map(x => ({ t: iso(x.ds[0]), x: x.l.text }));
  const hasDue = /jatuh\s*temp|(?<!amount\s?)\bdue\b|[do0]ue\s*dat/i.test(all), t = [...new Set(single.map(s => s.t))].sort();
  const day = t[0] || '', due = hasDue ? t.filter(x => x > day && new Date(x) - new Date(day) < 150 * 864e5).at(-1) || '' : ''; // jatuh tempo wajar: paling lama 5 bulan
  if (hasDue && !due) ragu.push(['due', 'Jatuh tempo tidak terbaca']);

  const ang = body.match(/(?:angsuran|instal+ment|cicilan|tahap|\()\D{0,12}?(\d{1,2})\s*\/\s*(\d{2,3})\s*\)?/i), per = period(body.replace(/\n/g, '  '));
  // kode brand ditulis hanya bila nama toko belum menyebut semua brand toko itu, mis. ARNOLD PALMER ... VL/VD/AP
  const code = { 787: 'VL', 1270: 'VD', 790: 'AP', 788: 'KC' }, named = [/ARNOLD PALMER/.test(toko) && '790', /VALINO/.test(toko) && '787'].filter(Boolean);
  const ids = (d && store(d[0]) ? pattern(d[0]).map(b => b.id) : brand).filter(b => code[b]);
  const tags = ids.length === named.length && ids.every(b => named.includes(b)) ? '' : ['787', '1270', '788', '790'].filter(b => ids.includes(b)).map(b => code[b]).join('/');
  // tagihan lain (pest control, jasa, dll.): pakai uraian pertama di tabel
  const item = jenis !== 'LAIN' || !a ? '' : lines.filter(l => l.y > a.y + a.h * .6 && (!z || l.y < z.y) && /[A-Za-z]{4}/.test(l.text) && !/ppn|vat|tax|total|jumlah|dis[ck]|dpp|amount|periode?$/i.test(l.text)).sort((p, q) => p.y - q.y || p.x0 - q.x0)[0]?.text.toUpperCase().slice(0, 80) || '';
  const ket = jenis === 'LAIN' ? (item ? item + (toko ? `-SR ${toko}` : '') : '') : [label, ang && jenis === 'RENT' ? `(${ang[1]}/${ang[2]})` : '', per].filter(Boolean).join(' ') + (toko ? `-SR ${toko}` : '') + (tags ? ' ' + tags : '');
  if (jenis !== 'LAIN' && !per) ragu.push(['ket', 'Periode tidak tertulis di invoice, tambahkan di deskripsi bila perlu']);

  let s = supplier(lines, jenis, brand, store(d?.[0])?.v); const cust = lines.find(l => OWN.test(l.text));
  const main = vendorName(store(d?.[0])?.v);
  if (main && jenis !== 'LAIN' && !vendors.some(v => v[0] === s.nama)) { s = { nama: main, mirip: [] }; ragu.push(['supplier', 'Nama supplier tidak terbaca, diisi dari master toko']); }
  if (s.seri) ragu.push(['supplier', 'Ada beberapa kontak dengan nama PT yang sama, pastikan supplier sudah benar']);
  const taxLine = lines.filter(l => /pph|income\s*tax|pot?ongan/i.test(l.text)).map(l => l.text).join(' '), rate = taxLine.match(/(\d{1,2}(?:[.,]\d+)?)\s*%/);
  const pj = /4\s*(?:ayat|\(|art|pasal)?\s*\(?\s*2/i.test(taxLine) ? '4 ayat 2' : /\b23\b/.test(taxLine) ? '23' : /\b21\b/.test(taxLine) ? '21' : '';
  const note = [];
  if (pj) note.push(`Dokumen meminta potong PPh ${pj}${rate ? ' tarif ' + rate[1] + '%' : ''}`);
  if (/reimburs/i.test(all)) note.push('Reimbursement' + (/tidak\s*akan\s*dikenakan|tidak\s*perlu\s*dibayar/i.test(all) ? ', dokumen menyatakan tidak perlu dibayar' : ''));
  if (s.mirip.length) note.push('Kontak mirip: ' + s.mirip.join(' / '));

  return {
    no: invoiceNo(lines), tgl: day, due, supplier: s.nama, customer: cust ? 'PT Bina Busana Internusa' : '',
    uang: usd ? 'USD' : 'IDR', dpp: m.dpp, ppn: m.ppn, meterai: m.meterai, total: m.total, jenis, ket, toko, dept: d ? String(d[0]) : '', brand,
    pph: { jenis: pj, tarif: rate ? +rate[1].replace(',', '.') : pj === '4 ayat 2' ? 10 : 0 }, catatan: note.join('. '), ragu,
  };
}
