#!/usr/bin/env bash
# Cek cepat di VPS: backend (port 3107) + layanan AI (satu-ml). Hanya membaca; tidak menulis ke database.
# Pakai (dari folder be):  bash scripts/cek-vps.sh
# Alamat lain:             API=http://127.0.0.1:3107 AI=http://127.0.0.1:7777/ai bash scripts/cek-vps.sh
API=${API:-http://127.0.0.1:3107}
AI_ENV=$(grep -E '^AI_URL=' .env 2>/dev/null | head -1 | cut -d= -f2- | tr -d '"'"'"' ')
AI=${AI:-${AI_ENV:-http://127.0.0.1:7777/ai}}

echo "== pm2"
pm2 ls 2>/dev/null | grep -E 'satu-(api|ml)' || echo "pm2 tidak ditemukan / proses satu-* tidak ada"

echo; echo "== backend $API"
curl -fsS -m 5 "$API/health" && echo || echo "GAGAL: backend tidak menjawab"
if curl -fsS -m 5 "$API/openapi.json" | grep -q 'me/quiz'; then
  echo "OK: kode terbaru (endpoint Tebak Bibir /api/me/quiz ada)"
else
  echo "LAMA: /api/me/quiz tidak ada -> kode be belum terbaru atau pm2 belum di-restart"
fi

echo; echo "== backend -> AI"
if [ -n "$AI_ENV" ]; then echo "OK: AI_URL di .env = $AI_ENV"
else echo "KOSONG: AI_URL tidak diisi -> backend hanya memakai aturan cadangan (fallback)"; fi

echo; echo "== layanan AI $AI"
if curl -fsS -m 5 "$AI/status"; then
  echo
  echo "   (llm_tersedia harus true; llm_kurang harus []; mode_demo sebaiknya false di produksi)"
  n=$(curl -fsS -m 5 "$AI/kurikulum" | grep -o '"id"' | wc -l)
  echo "kurikulum AI: $n latihan (versi sekarang 98; 0 = AI rusak)"
else
  echo "GAGAL: layanan AI tidak menjawab -> pm2 logs satu-ml"
fi
