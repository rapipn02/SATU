-- Tebak Bibir: anak menonton video bibir lalu memilih bunyi yang diucapkan (latihan memahami ucapan).
-- Satu baris = satu jawaban. Benar/salah dihitung server (item = chosen).
create table if not exists public.lip_quiz (
  id          uuid primary key default gen_random_uuid(),
  student_id  uuid not null references public.students(id) on delete cascade,
  item        text not null,               -- latihan peta yang diputar (mis. t1-a)
  chosen      text not null,               -- latihan yang dipilih anak
  correct     boolean not null,
  response_ms int check (response_ms >= 0),
  source      text not null check (source in ('school', 'home')),
  created_at  timestamptz not null default now()
);
create index if not exists lip_quiz_student_created_idx on public.lip_quiz(student_id, created_at desc);
alter table public.lip_quiz enable row level security;
