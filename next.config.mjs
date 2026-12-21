const iso = [{ key: 'Cross-Origin-Opener-Policy', value: 'same-origin' }, { key: 'Cross-Origin-Embedder-Policy', value: 'require-corp' }]; // mengaktifkan multi-thread untuk OCR
const keep = [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }]; // model OCR cukup diunduh sekali
export default {
  poweredByHeader: false,
  experimental: { serverActions: { bodySizeLimit: '4mb' } }, // upload tagihan lama
  turbopack: { root: import.meta.dirname },
  headers: async () => [
    { source: '/:path*', headers: [...iso, { key: 'X-Robots-Tag', value: 'noindex' }, { key: 'X-Frame-Options', value: 'DENY' }] },
    { source: '/ocr/:file(.*\\.onnx|.*\\.wasm)', headers: keep },
  ],
};
