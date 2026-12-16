// OCR di perangkat (PaddleOCR v5 mobile lewat ONNX Runtime Web). Gambar tidak pernah dikirim ke server.
// Masuk: {id, bitmap}. Keluar: {id, progress} lalu {id, lines} atau {id, error}.
importScripts('ort.wasm.min.js');
const base = self.location.href.replace(/[^/]*$/, '');
ort.env.wasm.wasmPaths = base;
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;

let models;
const load = () => models ??= (async () => {
  const opt = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' };
  const [det, rec, dict] = await Promise.all([
    ort.InferenceSession.create(base + 'det.onnx', opt),
    ort.InferenceSession.create(base + 'rec.onnx', opt),
    fetch(base + 'dict.json').then(r => r.json())]);
  return { det, rec, dict: ['', ...dict, ' '] };
})().catch(e => { models = null; throw e; });

const DET = 1280, REC_H = 48, LONG = 16; // baris lebih panjang dari LONG x tinggi dipecah
const ctxOf = (w, h) => new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });

// RGBA -> tensor CHW urutan BGR
function tensor(ctx, w, h, mean, std, padW = w) {
  const px = ctx.getImageData(0, 0, w, h).data, n = padW * h, out = new Float32Array(3 * n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, o = y * padW + x;
    for (let c = 0; c < 3; c++) out[c * n + o] = (px[i + 2 - c] / 255 - mean[c]) / std[c];
  }
  return new ort.Tensor('float32', out, [1, 3, h, padW]);
}

function hull(p) {
  p.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = q => { const s = []; for (const c of q) { while (s.length > 1 && (s.at(-1)[0] - s.at(-2)[0]) * (c[1] - s.at(-2)[1]) - (s.at(-1)[1] - s.at(-2)[1]) * (c[0] - s.at(-2)[0]) <= 0) s.pop(); s.push(c); } s.pop(); return s; };
  return half(p).concat(half([...p].reverse()));
}
// Persegi terkecil yang membungkus satu baris teks, sumbu panjang dianggap arah baca
function minRect(pts) {
  const h = hull(pts); let best = null;
  for (let i = 0; i < h.length; i++) {
    const a = h[i], b = h[(i + 1) % h.length], t = Math.atan2(b[1] - a[1], b[0] - a[0]), c = Math.cos(t), s = Math.sin(t);
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const [x, y] of h) { const u = x * c + y * s, v = y * c - x * s; x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v); }
    const w = x1 - x0, g = y1 - y0;
    if (!best || w * g < best.w * best.h) { const u = (x0 + x1) / 2, v = (y0 + y1) / 2; best = { cx: u * c - v * s, cy: u * s + v * c, w, h: g, a: t }; }
  }
  if (!best) return null;
  // normalkan ke sudut -45..45 derajat supaya teks dibaca kiri ke kanan
  while (best.a > Math.PI / 4) { best.a -= Math.PI / 2;[best.w, best.h] = [best.h, best.w]; }
  while (best.a <= -Math.PI / 4) { best.a += Math.PI / 2;[best.w, best.h] = [best.h, best.w]; }
  return best;
}

function boxes(prob, W, H) {
  const seen = new Uint8Array(W * H), stack = new Int32Array(W * H), out = [];
  for (let s = 0; s < W * H; s++) {
    if (seen[s] || prob[s] <= .3) continue;
    let top = 0, n = 0, sum = 0; const edge = []; stack[top++] = s; seen[s] = 1;
    while (top) {
      const i = stack[--top], x = i % W, y = (i - x) / W; n++; sum += prob[i]; let e = x === 0 || y === 0 || x === W - 1 || y === H - 1;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
        const j = Y * W + X; if (prob[j] <= .3) { e = true; continue; } if (!seen[j]) { seen[j] = 1; stack[top++] = j; }
      }
      if (e) edge.push([x, y]);
    }
    if (n < 12 || sum / n < .5) continue;
    const r = minRect(edge); if (!r || Math.min(r.w, r.h) < 2) continue;
    const d = r.w * r.h * 1.6 / (2 * (r.w + r.h)); r.edge = edge; r.d = d; r.w += 2 * d; r.h += 2 * d; out.push(r);
  }
  return out;
}

// Baris panjang di kertas melengkung: potong di sela kata, lalu ikuti kemiringan tiap potongan
function pieces(b, draw) {
  const n = Math.ceil(b.w / b.h / LONG); if (n < 2) return [b];
  const W = Math.round(b.w / b.h * 24), px = draw(b, W, 24).getImageData(0, 0, W, 24).data, ink = new Float32Array(W);
  for (let x = 0; x < W; x++) { let lo = 255, hi = 0; for (let y = 4; y < 20; y++) { const v = px[(y * W + x) * 4 + 1]; lo = Math.min(lo, v); hi = Math.max(hi, v); } ink[x] = hi - lo; }
  const cuts = [0];
  for (let k = 1; k < n; k++) { // kolom paling kosong di sekitar titik potong
    const c = W * k / n, R = W / n * .3; let best = [1e9, c];
    for (let x = Math.round(c - R); x < c + R; x++) { let s = 0; for (let q = -3; q <= 3; q++) s += ink[x + q] || 0; s += Math.abs(x - c) * .2; if (s < best[0]) best = [s, x]; }
    cuts.push(best[1]);
  }
  cuts.push(W);
  const co = Math.cos(b.a), si = Math.sin(b.a), uv = b.edge.map(([x, y]) => [(x - b.cx) * co + (y - b.cy) * si, (y - b.cy) * co - (x - b.cx) * si]), out = [];
  for (let k = 0; k < n; k++) {
    const u0 = cuts[k] / W * b.w - b.w / 2, u1 = cuts[k + 1] / W * b.w - b.w / 2, uc = (u0 + u1) / 2, p = uv.filter(([u]) => u >= u0 && u <= u1); if (p.length < 8) continue;
    const mu = p.reduce((s, q) => s + q[0], 0) / p.length, mv = p.reduce((s, q) => s + q[1], 0) / p.length;
    const sl = Math.max(-.12, Math.min(.12, p.reduce((s, q) => s + (q[0] - mu) * (q[1] - mv), 0) / (p.reduce((s, q) => s + (q[0] - mu) ** 2, 0) || 1)));
    const r = p.map(([u, v]) => v - mv - sl * (u - mu)).sort((x, y) => x - y), lo = r[r.length * .04 | 0], hi = r[r.length * .96 | 0], vc = mv + sl * (uc - mu) + (lo + hi) / 2;
    out.push({ cx: b.cx + uc * co - vc * si, cy: b.cy + uc * si + vc * co, w: u1 - u0, h: hi - lo + 2 * b.d, a: b.a + Math.atan(sl) });
  }
  return out.length ? out : [b];
}

async function recognize(bitmap, step) {
  const { det, rec, dict } = await load();
  const iw = bitmap.width, ih = bitmap.height, k = DET / Math.max(iw, ih);
  const W = Math.max(32, Math.round(iw * k / 32) * 32), H = Math.max(32, Math.round(ih * k / 32) * 32), sx = iw / W, sy = ih / H;
  const c0 = ctxOf(W, H); c0.imageSmoothingQuality = 'high'; c0.drawImage(bitmap, 0, 0, W, H); const t0 = performance.now(); let tr = 0;
  const dr = await det.run({ [det.inputNames[0]]: tensor(c0, W, H, [.485, .456, .406], [.229, .224, .225]) });
  const bs = boxes(dr[det.outputNames[0]].data, W, H), lines = [], t1 = performance.now();
  const draw = (b, w, h) => { const c = ctxOf(w, h); c.imageSmoothingQuality = 'high'; c.translate(w / 2, h / 2); c.scale(w / (b.w * sx), h / (b.h * sy)); c.rotate(-b.a); c.translate(-b.cx * sx, -b.cy * sy); const A = Math.abs(Math.cos(b.a)), B = Math.abs(Math.sin(b.a)), p = b.w * sx, q = b.h * sy, hw = (p * A + q * B) / 2 + 2, hh = (p * B + q * A) / 2 + 2, x = Math.max(0, Math.floor(b.cx * sx - hw)), y = Math.max(0, Math.floor(b.cy * sy - hh)), bw = Math.min(iw - x, Math.ceil(2 * hw + 1)), bh = Math.min(ih - y, Math.ceil(2 * hh + 1)); if (bw > 0 && bh > 0) c.drawImage(bitmap, x, y, bw, bh, x, y, bw, bh); return c; }; // hanya potongan yang dipakai
  for (let i = 0; i < bs.length; i++) {
    if (i % 4 === 0) step(i / bs.length);
    const b = bs[i], bw = b.w * sx, bh = b.h * sy; let text = '', conf = 0, n = 0;
    for (const q of pieces(b, draw)) {
      const w = Math.max(8, Math.min(1600, Math.round(q.w * sx * REC_H / (q.h * sy)))), x = tensor(draw(q, w, REC_H), w, REC_H, [.5, .5, .5], [.5, .5, .5], Math.max(160, w)), ts = performance.now(), o = (await rec.run({ [rec.inputNames[0]]: x }))[rec.outputNames[0]]; tr += performance.now() - ts;
      const [, T, C] = o.dims, p = o.data; let prev = 0; text += ' ';
      for (let t = 0; t < T; t++) {
        let m = 0, v = -1; for (let j = 0; j < C; j++) { const z = p[t * C + j]; if (z > v) { v = z; m = j; } }
        if (m && m !== prev) { text += dict[m] ?? ''; conf += v; n++; } prev = m;
      }
    }
    text = text.replace(/\s+/g, ' ').trim(); if (text && conf / n > .5) lines.push({ text, conf: conf / n, cx: b.cx * sx, cy: b.cy * sy, w: bw, h: bh, a: b.a });
  }
  console.log(`OCR deteksi ${Math.round(t1 - t0)} ms, baca ${Math.round(tr)} ms, lainnya ${Math.round(performance.now() - t1 - tr)} ms, ${lines.length} baris`);
  // luruskan koordinat sesuai kemiringan foto, supaya baris tabel sejajar
  const an = lines.filter(l => l.w > 4 * l.h).map(l => l.a).sort((x, y) => x - y), a = an[an.length >> 1] || 0, co = Math.cos(a), si = Math.sin(a);
  return lines.map(l => { const x = l.cx * co + l.cy * si, y = l.cy * co - l.cx * si; return { text: l.text, conf: +l.conf.toFixed(3), x0: Math.round(x - l.w / 2), x1: Math.round(x + l.w / 2), y: Math.round(y), h: Math.round(l.h) }; }).sort((p, q) => p.y - q.y);
}

let queue = Promise.resolve();
onmessage = ({ data: { id, bitmap } }) => {
  queue = queue.then(async () => {
    try { postMessage({ id, progress: 0 }); const lines = await recognize(bitmap, p => postMessage({ id, progress: p })); bitmap.close(); postMessage({ id, lines }); }
    catch (e) { postMessage({ id, error: String(e?.message || e) }); }
  });
};
