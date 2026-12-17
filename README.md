# Scan invoice non-PO

Foto atau upload invoice (JPG, PNG, PDF) dari HP atau komputer, cek hasil bacanya, lalu unduh Excel untuk Odoo.
OCR berjalan di browser (PaddleOCR + ONNX Runtime Web), jadi invoice tidak dikirim ke server dan tidak ada biaya API.

## Jalankan di komputer

    npm install
    npm run dev

Buka http://localhost:3000. Master data dibaca dari `data/master.json`.

## Deploy ke Vercel

1. Import repo ini di vercel.com (Framework: Next.js, pengaturan lain biarkan bawaan).
2. Isi Environment Variables:
   - `APP_PASSWORD`: password untuk masuk ke aplikasi
   - `MASTER_DATA`: seluruh isi file `data/master_env.txt`
3. Deploy. Setiap kali env diubah, lakukan Redeploy.

## Memperbarui master data

Ganti file Excel di folder induk, jalankan `update_master.ps1`, lalu salin isi `data/master_env.txt` yang baru ke `MASTER_DATA` di Vercel dan Redeploy.

Pembagian brand per toko diambil dari `Master pembagian brand*.xlsx` (kolom Dept Code, ID VENDOR, BRAND berisi VL, VD, AP, KC).
Daftar brand selalu ikut file itu. Persennya ikut invoice listrik terakhir di `UPLOAD SHOWROOM*.xlsx` bila brand-nya sama, selain itu dibagi rata.

Folder `data` berisi nama vendor dan sengaja tidak di-commit.

## Struktur

- `public/ocr/worker.js`: mesin OCR. File `pdf*` di folder itu disalin dari paket `pdfjs-dist`; salin ulang bila versinya dinaikkan.
- `lib/parse.js`: mengubah teks hasil OCR menjadi isian form. Pola invoice baru ditambahkan di sini.
- `lib/master.js`: pencocokan vendor, aturan akun dan pajak, format Excel.
