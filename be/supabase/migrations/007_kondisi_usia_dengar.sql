-- Usia mendengar: sejak kapan anak memakai alat bantu dengar / implan (null = belum / tidak tahu).
-- Tahap perkembangan bunyi dihitung dari tanggal ini, bukan tanggal lahir.
alter table public.students add column if not exists hearing_aid_since date;

-- Kondisi saat percobaan: {cahaya: 'ok'|'gelap'|'silau', kedekatan: 0-1, bising: bool}.
-- Dipakai untuk "kualitas data" (berapa % latihan dalam kondisi layak).
alter table public.attempts add column if not exists conditions jsonb;
