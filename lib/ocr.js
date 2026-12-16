// Jembatan ke public/ocr/worker.js
let worker, seq = 0; const jobs = new Map();
function start() {
  worker = new Worker('/ocr/worker.js');
  worker.onmessage = ({ data }) => {
    const j = jobs.get(data.id); if (!j) return;
    if (data.lines) { jobs.delete(data.id); j.ok(data.lines); } else if (data.error) { jobs.delete(data.id); j.no(new Error(data.error)); } else j.step(data.progress);
  };
  worker.onerror = () => { for (const j of jobs.values()) j.no(new Error('Mesin OCR gagal dimuat, cek koneksi lalu coba lagi')); jobs.clear(); worker = null; };
}
export function ocr(bitmap, step = () => {}) {
  if (!worker) start();
  return new Promise((ok, no) => { const id = ++seq; jobs.set(id, { ok, no, step }); worker.postMessage({ id, bitmap }, [bitmap]); });
}

// Perkecil foto kamera dan putar bila diminta. Sisi panjang 2400 px cukup untuk teks kecil invoice.
export async function toCanvas(src, turn = 0, max = 2400) {
  const b = await createImageBitmap(src), k = Math.min(1, max / Math.max(b.width, b.height)), w = Math.round(b.width * k), h = Math.round(b.height * k);
  const c = document.createElement('canvas'), t = ((turn % 4) + 4) % 4; c.width = t % 2 ? h : w; c.height = t % 2 ? w : h;
  const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.translate(c.width / 2, c.height / 2); x.rotate(t * Math.PI / 2); x.drawImage(b, -w / 2, -h / 2, w, h); b.close();
  return c;
}

// Draft disimpan di browser perangkat ini saja
const db = () => new Promise(ok => {
  setTimeout(ok, 3000, null);
  try { const q = indexedDB.open('scan-invoice-web', 1); q.onupgradeneeded = () => q.result.createObjectStore('inv', { keyPath: 'id' }); q.onsuccess = () => ok(q.result); q.onerror = () => ok(null); } catch { ok(null); }
});
let conn;
export async function store(fn, mode = 'readwrite') {
  const d = await (conn ??= db()); if (!d) return null;
  try { return await new Promise((ok, no) => { const q = fn(d.transaction('inv', mode).objectStore('inv')); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }); } catch { return null; }
}
