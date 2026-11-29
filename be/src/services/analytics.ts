/** Pantauan sekelas untuk grafik guru: satu panggilan, tidak perlu membuka anak satu per satu. */

import { db, TODAY_WIB } from "../db";
import { ITEM_PETA } from "../lib/peta";
import { classroomOf } from "./accounts";
import { allLevels } from "./practice";
import { classSounds } from "./sounds-status";

const HARI = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
const NILAI_STATUS: Record<string, number> = { belum_dilatih: 0, sedang_dilatih: 1, hampir_bisa: 2, sudah_bisa: 3 };
const HARI_MS = 86_400_000;
/** Anak perlu perhatian kalau tidak latihan selama ini, atau macet di satu level selama ini. */
export const BATAS_TIDAK_LATIHAN_HARI = 3;
export const BATAS_MACET_HARI = 7;

const satuDesimal = (n: number) => Math.round(n * 10) / 10;

/**
 * Tren harian kelas, ringkasan per anak (latihan, akurasi, menit, progres peta, penguasaan bunyi),
 * lama tiap anak di tiap level (dari latihan pertama di level itu sampai pertama dapat bintang;
 * yang belum dapat bintang dihitung sampai sekarang), dan daftar anak yang perlu perhatian.
 */
export async function classAnalytics(teacherId: string, classroomId?: string, days = 14) {
  const classroom = await classroomOf(teacherId, classroomId);
  const [harian, anak, level, bunyi, kurikulum, petaAnak, tebak] = await Promise.all([
    db().query<{ date: string; attempts: number; correct: number; accuracy: number; active: number }>(
      `select d::date::text as date,
              count(a.id)::int as attempts,
              (count(a.id) filter (where a.success))::int as correct,
              coalesce(round(avg(a.score)), 0)::int as accuracy,
              count(distinct a.student_id)::int as active
         from generate_series(${TODAY_WIB} - ($2::int - 1), ${TODAY_WIB}, interval '1 day') d
         left join (attempts a join students s on s.id = a.student_id and s.classroom_id = $1)
                on (a.created_at at time zone 'Asia/Jakarta')::date = d::date
        group by d order by d`,
      [classroom.id, days],
    ),
    db().query<{
      id: string; nickname: string; isLocked: boolean; attempts: number; correct: number; accuracy: number;
      minutes: number; practiceDays: number; lastAt: string | null; itemsDone: number;
    }>(
      `select s.id, s.nickname, s.is_locked as "isLocked",
              count(a.id)::int as attempts,
              (count(a.id) filter (where a.success))::int as correct,
              coalesce(round(avg(a.score)), 0)::int as accuracy,
              coalesce(round(sum(a.duration_ms) / 60000.0), 0)::int as minutes,
              count(distinct (a.created_at at time zone 'Asia/Jakarta')::date)::int as "practiceDays",
              (select max(created_at) from attempts where student_id = s.id) as "lastAt",
              (select count(*) from item_progress ip where ip.student_id = s.id and ip.best_stars >= 1
                  and ip.item_id = any($3::text[]))::int as "itemsDone"
         from students s
         left join attempts a on a.student_id = s.id
               and (a.created_at at time zone 'Asia/Jakarta')::date > ${TODAY_WIB} - $2::int
        where s.classroom_id = $1
        group by s.id order by s.nickname`,
      [classroom.id, days, ITEM_PETA],
    ),
    db().query<{
      studentId: string; levelId: string; title: string; orderNo: number; mulai: string; tuntas: string | null;
      attempts: number; minutes: number;
    }>(
      `select a.student_id as "studentId", a.level_id as "levelId", l.title, l.order_no as "orderNo",
              min(a.created_at) as mulai,
              min(a.created_at) filter (where a.stars >= 1) as tuntas,
              count(a.id)::int as attempts,
              coalesce(round(sum(a.duration_ms) / 60000.0), 0)::int as minutes
         from attempts a
         join students s on s.id = a.student_id and s.classroom_id = $1
         join levels l on l.id = a.level_id
        group by a.student_id, a.level_id, l.title, l.order_no
        order by l.order_no`,
      [classroom.id],
    ),
    classSounds(classroom.id),
    allLevels(),
    // Bintang terbaik + jumlah percobaan tiap latihan peta, per anak (untuk tabel per level peta).
    db().query<{ studentId: string; itemId: string; stars: number; attempts: number }>(
      `select s.id as "studentId", i.item_id as "itemId",
              coalesce(ip.best_stars, 0)::int as stars,
              (select count(*) from attempts a where a.student_id = s.id and a.item = i.item_id)::int as attempts
         from students s
         cross join unnest($2::text[]) as i(item_id)
         left join item_progress ip on ip.student_id = s.id and ip.item_id = i.item_id
        where s.classroom_id = $1`,
      [classroom.id, ITEM_PETA],
    ),
    // Tebak Bibir (memahami ucapan) dalam rentang hari yang sama.
    db().query<{ studentId: string; item: string; chosen: string; correct: boolean }>(
      `select q.student_id as "studentId", q.item, q.chosen, q.correct
         from lip_quiz q join students s on s.id = q.student_id and s.classroom_id = $1
        where (q.created_at at time zone 'Asia/Jakarta')::date > ${TODAY_WIB} - $2::int`,
      [classroom.id, days],
    ),
  ]);

  const kini = Date.now();
  const hariAntara = (dari: string, sampai: number) => satuDesimal((sampai - new Date(dari).getTime()) / HARI_MS);
  const lamaLevel = level.rows.map((l) => {
    const ms = (l.tuntas ? new Date(l.tuntas).getTime() : kini) - new Date(l.mulai).getTime();
    return {
      ...l,
      status: l.tuntas ? ("tuntas" as const) : ("berjalan" as const),
      hari: satuDesimal(ms / HARI_MS),
      jam: satuDesimal(ms / 3_600_000), // anak sering tuntas dalam hitungan jam; hari dibulatkan jadi 0
    };
  });

  const statusPerAnak = new Map(bunyi.students.map((s) => [s.id, s.status]));
  const students = anak.rows.map((s) => {
    const milik = lamaLevel.filter((l) => l.studentId === s.id);
    const terbaru = [...milik].sort((a, b) => b.orderNo - a.orderNo);
    const sekarang = terbaru.find((l) => l.status === "berjalan") ?? terbaru[0] ?? null;
    const status = statusPerAnak.get(s.id) ?? {};
    const sejak = s.lastAt ? hariAntara(s.lastAt, kini) : null;
    const perhatian: string[] = [];
    if (sejak === null) perhatian.push("Belum pernah latihan");
    else if (sejak >= BATAS_TIDAK_LATIHAN_HARI) perhatian.push(`Tidak latihan ${Math.floor(sejak)} hari`);
    if (sekarang?.status === "berjalan" && sekarang.hari >= BATAS_MACET_HARI) {
      perhatian.push(`${Math.floor(sekarang.hari)} hari di ${sekarang.title}`);
    }
    if (s.attempts >= 5 && s.accuracy < 50) perhatian.push(`Akurasi ${s.accuracy}%`);
    return {
      ...s,
      progresPeta: Math.round((s.itemsDone * 100) / ITEM_PETA.length),
      bunyi: Object.fromEntries(
        bunyi.sounds.map((b) => [b, Math.round(((NILAI_STATUS[status[b] ?? "belum_dilatih"] ?? 0) * 100) / 3)]),
      ) as Record<string, number>,
      levelSekarang: sekarang && { levelId: sekarang.levelId, title: sekarang.title, hari: sekarang.hari, jam: sekarang.jam, status: sekarang.status },
      levels: milik.map(({ levelId, title, orderNo, status: st, hari, jam, attempts, minutes }) => ({
        levelId, title, orderNo, status: st, hari, jam, attempts, minutes,
      })),
      statusBunyi: status, // sudah_bisa | hampir_bisa | sedang_dilatih | belum_dilatih per bunyi
      tebak: ringkasTebak(tebak.rows.filter((q) => q.studentId === s.id)),
      petaItem: Object.fromEntries(
        petaAnak.rows.filter((r) => r.studentId === s.id).map((r) => [r.itemId, { stars: r.stars, attempts: r.attempts }]),
      ) as Record<string, { stars: number; attempts: number }>,
      perhatian,
    };
  });

  // Rata-rata lama sampai tuntas per level (hanya anak yang sudah tuntas di level itu).
  const perLevel = new Map<string, { levelId: string; title: string; orderNo: number; tuntas: number[]; berjalan: number }>(); // tuntas = jam
  for (const l of lamaLevel) {
    const p = perLevel.get(l.levelId) ?? { levelId: l.levelId, title: l.title, orderNo: l.orderNo, tuntas: [], berjalan: 0 };
    if (l.status === "tuntas") p.tuntas.push(l.jam);
    else p.berjalan++;
    perLevel.set(l.levelId, p);
  }

  const daily = harian.rows.map((r) => {
    const t = new Date(`${r.date}T00:00:00Z`);
    return { ...r, label: `${HARI[t.getUTCDay()]} ${t.getUTCDate()}/${t.getUTCMonth() + 1}` };
  });
  const totalLatihan = students.reduce((n, s) => n + s.attempts, 0);

  return {
    classroom,
    days,
    summary: {
      students: students.length,
      activeToday: daily.at(-1)?.active ?? 0,
      attempts: totalLatihan,
      minutes: students.reduce((n, s) => n + s.minutes, 0),
      accuracy: totalLatihan ? Math.round(students.reduce((n, s) => n + s.accuracy * s.attempts, 0) / totalLatihan) : 0,
      needAttention: students.filter((s) => s.perhatian.length).length,
    },
    daily,
    students,
    levels: [...perLevel.values()]
      .sort((a, b) => a.orderNo - b.orderNo)
      .map((p) => ({
        levelId: p.levelId,
        title: p.title,
        tuntas: p.tuntas.length,
        berjalan: p.berjalan,
        rataJamTuntas: p.tuntas.length ? satuDesimal(p.tuntas.reduce((a, b) => a + b, 0) / p.tuntas.length) : null,
        rataHariTuntas: p.tuntas.length ? satuDesimal(p.tuntas.reduce((a, b) => a + b, 0) / p.tuntas.length / 24) : null,
      })),
    // 4 level peta web anak (sama dengan laporan PDF): 5 latihan per level.
    peta: halamanPeta(kurikulum),
    // Pasangan yang paling sering tertukar saat Tebak Bibir (item diputar -> dikira apa).
    tertukar: tertukar(tebak.rows, kurikulum),
    sounds: bunyi.sounds.map((b) => ({
      bunyi: b,
      rata: students.length ? Math.round(students.reduce((n, s) => n + (s.bunyi[b] ?? 0), 0) / students.length) : 0,
    })),
  };
}

const NAMA_PETA = ["Huruf Vokal", "Huruf Konsonan", "Suku Kata", "Kata 2 Suku Kata"];

/** Halaman peta web anak: nama + 5 latihan (id dan teks), urut seperti ITEM_PETA. */
export function halamanPeta(levels: { items: { id: string; text: string }[] }[]) {
  const teks = new Map(levels.flatMap((l) => l.items.map((i) => [i.id, i.text] as const)));
  return NAMA_PETA.map((nama, k) => ({
    nama,
    items: ITEM_PETA.slice(k * 5, k * 5 + 5).map((id) => ({ id, text: teks.get(id) ?? id.replace(/^t\d+-/, "") })),
  }));
}

function ringkasTebak(rows: { correct: boolean }[]) {
  const benar = rows.filter((r) => r.correct).length;
  return { jawab: rows.length, benar, akurasi: rows.length ? Math.round((benar * 100) / rows.length) : 0 };
}

function tertukar(rows: { item: string; chosen: string; correct: boolean }[], levels: { items: { id: string; text: string }[] }[]) {
  const teks = new Map(levels.flatMap((l) => l.items.map((i) => [i.id, i.text] as const)));
  const hitung = new Map<string, number>();
  for (const r of rows) if (!r.correct) hitung.set(`${r.item}|${r.chosen}`, (hitung.get(`${r.item}|${r.chosen}`) ?? 0) + 1);
  return [...hitung.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([k, jumlah]) => {
      const [item, chosen] = k.split("|") as [string, string];
      const nama = (id: string) => teks.get(id) ?? id.replace(/^t\d+-/, "").toLowerCase();
      return { item: nama(item), chosen: nama(chosen), jumlah };
    });
}
