// Master data Odoo dan aturan bisnis. Diisi lewat setMaster() dari server setelah login, tidak ikut di bundle JS publik.
export let M = { V: [], DP: [], BR: [], C: [], T: [], S: {} };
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
export const words = s => String(s || '').toUpperCase().replace(/\(.*?\)/g, ' ').replace(/[^A-Z0-9]+/g, ' ').split(' ').filter(w => w && !['PT', 'CV', 'TBK'].includes(w));
export const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(s)) && new Date(s).toISOString().slice(0, 10) === s;

// Satu PT bisa punya beberapa kontak: dibedakan dari jenis tagihan dan brand di namanya
const UNTUK = { LISTRIK: /LIST|UTIL/i, RENT: /SEWA|RENT/i, SC: /\bSC\b/i, PL: /\bPL\b/i }, AP = /\(\s*AP\s*\)|ARNOLD/i, VL = /\(\s*VL\s*\)|VALINO/i;
export function matchVendor(name, jenis, brands = [], text = '') {
  const a = words(name); if (!a.length) return [];
  const wantAp = brands.includes('790'), wantVl = brands.includes('787') || brands.includes('1270');
  return vendors.map(([n]) => {
    const b = words(n), h = a.filter(t => b.includes(t)).length; let s = h / a.length - Math.max(0, b.length - h) * .03;
    if (s < .6) return [0, n];
    if (/DEPOSIT/i.test(n)) s -= .2; else if (UNTUK[jenis]?.test(n)) s += .2; else if (UNTUK[jenis] && Object.values(UNTUK).some(r => r.test(n))) s -= .1;
    const ap = AP.test(n), vl = VL.test(n); if (brands.length && ap !== vl) s += (ap ? wantAp : wantVl) ? .15 : -.25;
    const di = (n.match(/\(([^()]{5,})/)?.[1] || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); if (di.length > 4 && text.includes(di)) s += .1; // lokasi di dalam kurung disebut di invoice
    return [s, n];
  }).filter(x => x[0] >= .5).sort((x, y) => y[0] - x[0]).slice(0, 4);
}

export const even = ids => ids.map((id, i) => ({ id: String(id), p: i < ids.length - 1 ? r2(100 / ids.length) : r2(100 - r2(100 / ids.length) * (ids.length - 1)) }));
// Pembagian brand dari invoice listrik terakhir toko itu; null bila belum ada histori
export function pattern(deptId) {
  const s = M.S[dept(deptId)?.[1]]; if (!s) return null;
  const o = s.map(([ref, p]) => ({ id: String(M.BR.find(b => b[2] === ref)?.[0] || ''), p })); return o.every(x => x.id) ? o : null;
}
// Bagian DPP per brand; sisa pembulatan masuk ke brand terakhir
export function split(d) { let left = num(d.dpp); const t = left; return d.brand.map((b, i) => { const a = i < d.brand.length - 1 ? r2(t * num(b.p) / 100) : r2(left); left -= a; return a; }); }

export function prepare(p) {
  const pat = pattern(p.dept), h = p.pph, d = { ...p };
  d.akun = ['RENT', 'SC', 'PL'].includes(p.jenis) ? '108200' : p.jenis === 'LISTRIK' ? '708000' : '';
  d.brand = pat && p.brand.every(b => pat.some(x => x.id === b)) ? pat.map(b => ({ ...b })) : even(p.brand);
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
  if (Math.abs(diff) > 1.01) warn.push(`DPP + PPN + meterai selisih ${rp(diff)} dari total`);
  if (num(d.ppn) && !d.pajak) warn.push('Pajak PPN belum dipilih');
  if (!num(d.ppn) && d.pajak) warn.push('Pajak PPN dipilih padahal nilai PPN 0');
  if (d.due && isDate(d.tgl) && d.due < d.tgl) warn.push('Jatuh tempo lebih awal dari tanggal invoice');
  if (dept(d.dept)?.[3]) warn.push('Toko ini ditandai sudah tutup di master dept');
  if (!d.ket.trim()) warn.push('Deskripsi kosong');
  return { bad, warn: [...warn, ...(d.ragu || []).map(r => r[1])] };
}

/* ---------- Excel: format sama dengan sheet FIX ---------- */
export function sheets(rows) {
  const serial = s => { const [y, m, d] = s.split('-'); return { t: 'n', v: Date.UTC(y, m - 1, d) / 864e5 + 25569, z: 'dd/mm/yyyy' }; };
  const fix = [['NAMA SHOWROOM', null, 'ID VENDOR', null, 'TANGGAL', 'NO INVOICE', 'DESCRIPTION INVOICE', null, 'DISTRIBUTION INVOICE', null, 'AMOUNT', null, 'COA', 'Dept Code', 'Brand']];
  const cek = [['No invoice', 'Tanggal', 'Jatuh tempo', 'ID vendor', 'Supplier', 'Customer', 'DPP', 'PPN', 'Meterai', 'Total', 'Akun biaya', 'Nama showroom', 'Dept code', 'Dept', 'Brand', 'Pajak PPN', 'Pajak PPh', 'Deskripsi', 'Catatan']];
  for (const { data: d } of rows) {
    const pre = prepaid(d.akun), am = split(d), p = dept(d.dept), v = vendorId(d.supplier);
    d.brand.forEach((x, i) => { const b = brand(x.id); fix.push([d.toko, 'STANDARD', v, 'Retail', serial(d.tgl), d.no.trim(), d.ket, 'Item', (b[3] ? b[3] + '-' : '') + d.ket, 'IDR', am[i], 2, d.akun, pre ? '000' : p[1], pre ? '00' : b[2]]); });
    cek.push([d.no, serial(d.tgl), isDate(d.due) ? serial(d.due) : '', v, d.supplier, d.customer, num(d.dpp), num(d.ppn), num(d.meterai), num(d.total), d.akun, d.toko, p ? p[1] : '', p ? p[2] : '', d.brand.map(b => `${brand(b.id)[1]} ${b.p}%`).join(', '), d.pajak, d.pph, d.ket, d.catatan]);
  }
  return [['FIX', fix], ['Cek', cek]];
}
