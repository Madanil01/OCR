// Master data Odoo dan aturan bisnis. Diisi lewat setMaster() dari server setelah login, tidak ikut di bundle JS publik.
export let M = { V: [], DP: [], BR: [], C: [], T: [], S: {}, SR: {} }; // SR = master pembagian brand per toko: { deptCode: { b: [kode brand], v: ID vendor } }
export let vendors = [], PPN = [], PPH = [];
let vid = new Map();
export function setMaster(m) {
  if (M === m) return;
  M = m; const hit = {}; m.V.forEach(v => hit[v[1]] = (hit[v[1]] || 0) + 1);
  vendors = m.V.map(([id, n]) => [hit[n] > 1 ? `${n} [${id}]` : n, id]); vid = new Map(vendors); // nama dobel dibedakan dengan ID
  PPN = m.T.filter(t => /^PPNM.*EXCL/.test(t)); PPH = m.T.filter(t => /^Tax Pay/.test(t)); dept.list = m.DP;
}
export const vendorId = n => vid.get(n);
export const dept = Object.assign(id => M.DP.find(d => String(d[0]) === String(id)), { list: [] });
export const brand = id => M.BR.find(b => String(b[0]) === String(id));
export const prepaid = a => /^108/.test(a); // sewa, SC, PL dicatat di dept 000 dan brand 00
export const num = v => { const n = Number(v); return v === '' || v == null || !isFinite(n) ? 0 : n; };
export const r2 = n => Math.round(n * 100) / 100;
export const rp = n => n.toLocaleString('id-ID', { maximumFractionDigits: 2 });
// Mata uang: nilai disimpan sebagai angka biasa (1250.5). Tampilan mengikuti cara penulisan di invoice: Rp 1.250,5 atau USD 1,250.50
export const UANG = { IDR: { s: 'Rp', l: 'id-ID', d: 0 }, USD: { s: 'USD', l: 'en-US', d: 2 } };
const U = c => UANG[c] || UANG.IDR;
export const angka = (n, c) => num(n).toLocaleString(U(c).l, { minimumFractionDigits: n % 1 ? 2 : U(c).d, maximumFractionDigits: 2 });
export const uang = (n, c) => `${U(c).s} ${angka(n, c)}`;
// Ketikan pengguna menjadi angka: Rp memakai titik ribuan dan koma desimal, USD sebaliknya. "1500000.5" tetap dibaca desimal
export function bacaAngka(s, c) {
  let t = String(s).replace(/[^\d.,-]/g, ''); if (!/\d/.test(t)) return '';
  const [ribu, des] = (c || 'IDR') === 'USD' ? [',', '.'] : ['.', ','], lain = new RegExp(`^-?\\d+\\${ribu}\\d{1,2}$`);
  t = lain.test(t) ? t.replace(ribu, '.') : t.split(ribu).join('').replace(des, '.');
  const n = parseFloat(t); return isFinite(n) ? String(r2(n)) : '';
}
export const words = s => String(s || '').toUpperCase().replace(/\(.*?\)/g, ' ').replace(/[^A-Z0-9]+/g, ' ').split(' ').filter(w => w && !['PT', 'CV', 'TBK'].includes(w));
export const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(s)) && new Date(s).toISOString().slice(0, 10) === s;

// Satu PT bisa punya beberapa kontak: dibedakan dari jenis tagihan dan brand di namanya
const UNTUK = { LISTRIK: /LIST|UTIL/i, RENT: /SEWA|RENT/i, SC: /\bSC\b|CHARGE/i, PL: /\bPL\b|PROMO/i }, AP = /\(\s*AP\s*\)|ARNOLD/i, VL = /\(\s*VL\s*\)|VALINO/i;
export function matchVendor(name, jenis, brands = [], text = '', main = 0) {
  const a = words(name); if (!a.length) return [];
  const wantAp = brands.includes('790'), wantVl = brands.includes('787') || brands.includes('1270');
  return vendors.map(([n, id]) => {
    const b = words(n), h = a.filter(t => b.includes(t)).length; let s = h / a.length - Math.max(0, b.length - h) * .03;
    if (s < .6) return [0, n];
    if (/DEPOSIT/i.test(n)) s -= .2; else if (UNTUK[jenis]?.test(n)) s += .2; else if (UNTUK[jenis] && Object.values(UNTUK).some(r => r.test(n))) s -= .1;
    const ap = AP.test(n), vl = VL.test(n); if (brands.length && ap !== vl) s += (ap ? wantAp : wantVl) ? .15 : -.25;
    const di = (n.match(/\(([^()]{5,})/)?.[1] || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); if (di.length > 4 && !/^(ARNOLDPALMER|VALINO)$/.test(di) && text.includes(di)) s += .1; // lokasi di dalam kurung disebut di invoice
    if (id === main) s += .25; // kontak utama toko ini di master pembagian brand
    return [s, n];
  }).filter(x => x[0] >= .5).sort((x, y) => y[0] - x[0]).slice(0, 4);
}

export const even = ids => ids.map((id, i) => ({ id: String(id), p: i < ids.length - 1 ? r2(100 / ids.length) : r2(100 - r2(100 / ids.length) * (ids.length - 1)) }));
export const store = deptId => M.SR?.[dept(deptId)?.[1]]; // baris toko di master pembagian brand
export const vendorName = id => vendors.find(v => v[1] === id)?.[0];
const samePT = (a, b) => { const x = words(a), y = words(b); return x.slice(0, y.length).join() === y.slice(0, x.length).join(); }; // beda kontak, PT sama
const sameSet = (a, b) => a.length === b.length && a.every(x => b.includes(x));
// Daftar brand ikut master pembagian brand. Persen ikut master bila diisi, lalu invoice listrik terakhir bila brand-nya sama, selain itu dibagi rata.
// Toko yang tidak ada di master memakai pola invoice terakhir; null bila itu pun tidak ada.
export const hasRatio = deptId => { const m = store(deptId), s = M.S[dept(deptId)?.[1]]; return !m || m.b.length < 3 || !!m.p || !!s && sameSet(m.b, s.map(x => x[0])); };
// Nama toko untuk deskripsi. Kode brand ditulis bila nama toko belum menyebut semua brand toko itu, mis. ARNOLD PALMER ... VL/VD/AP
export function namaSR(deptId, brandIds = []) {
  const d = dept(deptId); if (!d) return null;
  const toko = d[2], code = { 787: 'VL', 1270: 'VD', 790: 'AP', 788: 'KC' }, named = [/ARNOLD PALMER/.test(toko) && '790', /VALINO/.test(toko) && '787'].filter(Boolean);
  const ids = (store(deptId) ? pattern(deptId).map(b => b.id) : brandIds).map(String).filter(b => code[b]);
  return { toko, tags: ids.length === named.length && ids.every(b => named.includes(b)) ? '' : ['787', '1270', '788', '790'].filter(b => ids.includes(b)).map(b => code[b]).join('/') };
}
// Ganti bagian "-SR nama toko" di akhir deskripsi
export const gantiToko = (ket, sr) => { const i = String(ket).lastIndexOf('-SR '); return (i >= 0 ? ket.slice(0, i) : String(ket).trimEnd()) + sr; };
export function pattern(deptId) {
  const m = store(deptId); let s = M.S[dept(deptId)?.[1]];
  if (m?.p) s = m.b.map((r, i) => [r, m.p[i]]); // persen dari master
  else if (m && !(s && sameSet(m.b, s.map(x => x[0])))) s = even(m.b).map(x => [x.id, x.p]);
  if (!s) return null;
  const o = s.map(([ref, p]) => ({ id: String(M.BR.find(b => b[2] === ref)?.[0] || ''), p })); if (!o.every(x => x.id)) return null;
  o.at(-1).p = r2(100 - o.slice(0, -1).reduce((a, x) => a + x.p, 0)); return o; // 33,33 x 3 digenapkan jadi 100
}
// Bagian DPP per brand; sisa pembulatan masuk ke brand terakhir
export function split(d) { let left = num(d.dpp); const t = left; return d.brand.map((b, i) => { const a = i < d.brand.length - 1 ? r2(t * num(b.p) / 100) : r2(left); left -= a; return a; }); }

export function prepare(p) {
  const pat = pattern(p.dept), h = p.pph, d = { ...p };
  d.uang = p.uang || 'IDR';
  d.akun = ['RENT', 'SC', 'PL'].includes(p.jenis) ? '108200' : p.jenis === 'LISTRIK' ? '708000' : '';
  d.brand = pat && (store(p.dept) || p.brand.every(b => pat.some(x => x.id === b))) ? pat.map(b => ({ ...b })) : even(p.brand);
  d.pajak = p.ppn ? PPN.find(t => Math.abs(parseFloat(t.slice(5)) - 100 * p.ppn / (p.dpp || 1)) < .3) || '' : '';
  d.pph = h.jenis && h.tarif ? PPH.find(t => t.includes(`PPH ${h.jenis} `) && t.includes(`(${h.tarif}%)`)) || '' : '';
  return d;
}

const norm = s => String(s || '').trim().toLowerCase();
export function issues(d, rows) {
  const bad = [], warn = [], sum = d.brand.reduce((a, b) => a + num(b.p), 0);
  if (!d.no.trim()) bad.push('No invoice kosong');
  if (!isDate(d.tgl)) bad.push('Tanggal invoice kosong');
  if (!vendorId(d.supplier)) bad.push('Supplier belum cocok dengan master kontak');
  if (!num(d.dpp)) bad.push('DPP kosong');
  if (!d.akun) bad.push('Akun biaya belum dipilih');
  if (!d.brand.length) bad.push('Brand belum dipilih'); else if (Math.abs(sum - 100) > .05) bad.push(`Pembagian brand berjumlah ${rp(r2(sum))}%, harus 100%`);
  if (d.akun && !prepaid(d.akun)) {
    if (!d.dept) bad.push('Dept code belum dipilih');
    const x = d.brand.filter(b => !brand(b.id)[2]); if (x.length) bad.push('Brand tanpa kode referensi: ' + x.map(b => brand(b.id)[1]).join(', '));
  }
  if (d.no.trim() && rows.filter(o => norm(o.data.no) === norm(d.no) && o.data.supplier === d.supplier).length > 1) bad.push('No invoice dobel di daftar ini');
  const diff = r2(num(d.dpp) + num(d.ppn) + num(d.meterai) - num(d.total));
  if (Math.abs(diff) > (d.uang === 'USD' ? .011 : 1.01)) warn.push(`DPP + PPN + meterai selisih ${uang(diff, d.uang)} dari total`);
  if (d.uang === 'USD' && num(d.meterai)) warn.push('Invoice USD biasanya tanpa meterai, cek lagi nilainya');
  if (num(d.ppn) && !d.pajak) warn.push('Pajak PPN belum dipilih');
  if (!num(d.ppn) && d.pajak) warn.push('Pajak PPN dipilih padahal nilai PPN 0');
  if (d.due && isDate(d.tgl) && d.due < d.tgl) warn.push('Jatuh tempo lebih awal dari tanggal invoice');
  if (dept(d.dept)?.[3]) warn.push('Toko ini ditandai sudah tutup di master dept');
  const m = store(d.dept);
  if (m) {
    const own = d.brand.map(b => brand(b.id)[2]);
    if (d.brand.length && !sameSet(m.b, own)) warn.push('Brand berbeda dari master pembagian brand: ' + m.b.map(r => M.BR.find(b => b[2] === r)?.[1]).join(', '));
    else if (!hasRatio(d.dept) && d.brand.every(b => Math.abs(num(b.p) - 100 / d.brand.length) < .02)) warn.push('Persen brand toko ini belum ada di master, sementara dibagi rata');
    const v = vendorName(m.v); if (v && vendorId(d.supplier) && d.jenis !== 'LAIN' && !samePT(v, d.supplier)) warn.push('Supplier berbeda dari master toko ini: ' + v);
  }
  if (!d.ket.trim()) warn.push('Deskripsi kosong');
  return { bad, warn: [...warn, ...(d.ragu || []).map(r => r[1])] };
}

/* ---------- Excel: format sama dengan sheet FIX ---------- */
export function sheets(rows) {
  const duit = v => ({ t: 'n', v, z: v % 1 ? '#,##0.00' : '#,##0' }); // tetap angka di Excel, hanya tampilannya diberi pemisah ribuan
  const serial = s => { const [y, m, d] = s.split('-'); return { t: 'n', v: Date.UTC(y, m - 1, d) / 864e5 + 25569, z: 'dd/mm/yyyy' }; };
  const fix = [['NAMA SHOWROOM', null, 'ID VENDOR', null, 'TANGGAL', 'NO INVOICE', 'DESCRIPTION INVOICE', null, 'DISTRIBUTION INVOICE', null, 'AMOUNT', null, 'COA', 'Dept Code', 'Brand']];
  const cek = [['No invoice', 'Tanggal', 'Jatuh tempo', 'ID vendor', 'Supplier', 'Customer', 'Mata uang', 'DPP', 'PPN', 'Meterai', 'Total', 'Akun biaya', 'Nama showroom', 'Dept code', 'Dept', 'Brand', 'Pajak PPN', 'Pajak PPh', 'Deskripsi', 'Catatan']];
  for (const { data: d } of rows) {
    const pre = prepaid(d.akun), am = split(d), p = dept(d.dept), v = vendorId(d.supplier);
    d.brand.forEach((x, i) => { const b = brand(x.id); fix.push([d.toko, 'STANDARD', v, 'Retail', serial(d.tgl), d.no.trim(), d.ket, 'Item', (b[3] ? b[3] + '-' : '') + d.ket, d.uang || 'IDR', duit(am[i]), 2, d.akun, pre ? '000' : p[1], pre ? '00' : b[2]]); });
    cek.push([d.no, serial(d.tgl), isDate(d.due) ? serial(d.due) : '', v, d.supplier, d.customer, d.uang || 'IDR', ...[d.dpp, d.ppn, d.meterai, d.total].map(x => duit(num(x))), d.akun, d.toko, p ? p[1] : '', p ? p[2] : '', d.brand.map(b => `${brand(b.id)[1]} ${b.p}%`).join(', '), d.pajak, d.pph, d.ket, d.catatan]);
  }
  return [['FIX', fix], ['Cek', cek]];
}
