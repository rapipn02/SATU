# RupaKata

Kata yang bisa dilihat.

RupaKata adalah platform web latihan bicara dan membaca bibir untuk anak Tuli. Kamera laptop sekolah dan ponsel orang tua dipakai sebagai cermin latihan: bentuk bibir anak dinilai langsung di browser, lalu hasilnya bisa dipantau guru dan orang tua.

Demo: https://tunarungu.neotelemetri.id

## Fitur

- **Cermin Ajaib**: latihan bentuk bibir dengan skor kemiripan, bintang, dan saran perbaikan.
- **Lampu Kesiapan**: memeriksa cahaya, jarak wajah, dan bising ruangan sebelum latihan dimulai.
- **Tebak Bibir**: latihan memahami ucapan dari video gerak bibir tanpa suara.
- **Tugas harian**: usulan latihan dari sistem, disetujui guru, dikerjakan anak di rumah bersama orang tua.
- **Pantau Kelas**: grafik perkembangan per anak dan per kelas, serta laporan PDF.
- **Kak Pipit**: tanya jawab untuk orang tua berdasarkan data latihan anak.

Video dan suara anak diproses di perangkat dan tidak dikirim ke server.

## Struktur

| Folder | Isi |
|---|---|
| `fe/` | Web anak, orang tua (`/ortu`), dan guru (`/guru`). React, Vite, TypeScript, MediaPipe |
| `be/` | API. Node.js, Express, TypeScript, PostgreSQL (Supabase) |
| `aisatu-main/` | Layanan AI. Python, FastAPI: penguasaan bunyi (Bayesian Knowledge Tracing) dan penyusun kalimat (Gemini) |

## Menjalankan di lokal

Butuh Node.js 22+ dan Python 3.11+.

Backend dengan database lokal (PGlite) dan data demo, tanpa Supabase:

```bash
cd be
npm install
npm run dev:lokal
```

Frontend, di terminal lain:

```bash
cd fe
npm install
npm run dev
```

Buka http://localhost:5173. Akun demo lokal: guru `guru@satu.test`, orang tua `ortu.andi@satu.test`, kata sandi `satu12345`, PIN anak gambar 1, 2, 3.

Layanan AI (opsional; tanpa ini backend memakai aturan cadangan):

```bash
cd aisatu-main/backend
python -m venv .venv
.venv/bin/pip install -r requirements.txt   # Windows: .\.venv\Scripts\pip
cp .env.example .env                         # isi kunci Gemini
.venv/bin/python -m uvicorn main:app --port 8000
```

Lalu isi `AI_URL=http://127.0.0.1:8000/ai` di `be/.env`.

## Dokumentasi API

Saat backend berjalan, dokumentasi endpoint ada di `/docs`.
