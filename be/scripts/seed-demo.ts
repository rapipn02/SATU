/**
 * Data contoh untuk mencoba RupaKata di laptop: 1 guru, 2 kelas, 8 anak, orang tua aktif, riwayat latihan
 * 10 hari (dengan data kondisi), dan tugas. Dipanggil otomatis oleh `npm run dev:lokal` saat DB lokal kosong.
 * Semua akun memakai kata sandi DEMO_SANDI dan PIN gambar DEMO_PIN.
 */
import type { Db } from "../src/db";
import { starsFor } from "../src/lib/stars";
import { createTeacher } from "../src/seed";
import { createHomework } from "../src/services/homework";
import { acceptInvite, addStudent } from "../src/services/parents";

export const DEMO_GURU = "guru@satu.test";
export const DEMO_SANDI = "satu12345";
export const DEMO_PIN = [1, 2, 3];

const ANAK: { kelas: "A" | "B"; nama: string; lahir: string | null; alat: string | null; rajin: number }[] = [
  { kelas: "A", nama: "Andi", lahir: "2018-03-14", alat: "2021-06-01", rajin: 0.9 },
  { kelas: "A", nama: "Budi", lahir: "2019-01-20", alat: "2020-02-10", rajin: 0.7 },
  { kelas: "A", nama: "Citra", lahir: "2017-08-05", alat: null, rajin: 0.8 },
  { kelas: "A", nama: "Dewi", lahir: "2018-11-30", alat: "2023-01-15", rajin: 0.5 },
  { kelas: "A", nama: "Eka", lahir: null, alat: null, rajin: 0.3 },
  { kelas: "B", nama: "Fajar", lahir: "2016-05-09", alat: "2019-09-01", rajin: 0.8 },
  { kelas: "B", nama: "Gita", lahir: "2017-02-22", alat: "2018-04-01", rajin: 0.6 },
  { kelas: "B", nama: "Hana", lahir: "2019-07-07", alat: null, rajin: 0.4 },
];

/** Angka acak tetap (sama tiap seed) supaya data demo bisa diulang. */
function acak(seed: number) {
  let s = seed;
  return () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
}

export async function seedDemo(database: Db) {
  const { rows: ada } = await database.query("select 1 from teachers where email = $1", [DEMO_GURU]);
  if (ada.length) return false;

  const teacherId = await createTeacher(database, { name: "Bu Rina", email: DEMO_GURU, password: DEMO_SANDI, classroom: "Kelas A" });
  const kelasA = (await database.query<{ id: string }>("select id from classrooms where teacher_id = $1", [teacherId])).rows[0].id;
  const kelasB = (await database.query<{ id: string }>(
    "insert into classrooms (teacher_id, name) values ($1, 'Kelas B') returning id", [teacherId],
  )).rows[0].id;

  // Latihan level 1-3 (vokal, konsonan, suku kata) supaya peta dan tabel bunyi terisi.
  const { rows: levels } = await database.query<{ id: string; items: { id: string }[] }>(
    "select id, items from levels order by order_no limit 3",
  );

  for (const [n, a] of ANAK.entries()) {
    const s = await addStudent(teacherId, {
      nickname: a.nama,
      classroomId: a.kelas === "A" ? kelasA : kelasB,
      picturePassword: DEMO_PIN,
      birthDate: a.lahir ?? undefined,
      hearingAidSince: a.alat ?? undefined,
      parentName: `Ibu ${a.nama}`,
      parentWhatsapp: `62812000000${n}`,
    });
    await acceptInvite(s.invite.inviteToken, { email: `ortu.${a.nama.toLowerCase()}@satu.test`, password: DEMO_SANDI });

    // Riwayat 10 hari: anak rajin latihan lebih sering dan lebih akurat; bunyi awal lebih dikuasai.
    const r = acak(n + 7);
    // Hari pertama anak masuk tiap level; bintang pertama baru datang 1-4 hari kemudian (lebih cepat kalau rajin).
    const masuk = new Map<string, number>();
    const tunda = 1 + Math.round((1 - a.rajin) * 3);
    for (let hari = 9; hari >= 0; hari--) {
      if (r() > a.rajin) continue;
      const jumlah = 2 + Math.floor(r() * 4);
      for (let k = 0; k < jumlah; k++) {
        // Naik level bertahap: anak rajin sampai level 3 dalam 10 hari, yang jarang latihan tetap di level awal.
        // Sesekali mengulang level sebelumnya.
        const maju = Math.floor(((9 - hari) / 9) * levels.length * a.rajin);
        const level = levels[Math.max(0, Math.min(levels.length - 1, maju - (r() < 0.25 ? 1 : 0)))];
        const item = level.items[Math.floor(r() * level.items.length)].id;
        const kemiripan = Math.min(1, 0.3 + a.rajin * 0.5 + r() * 0.3 - (9 - hari) * 0.01);
        if (!masuk.has(level.id)) masuk.set(level.id, hari);
        const sudahCukupLama = masuk.get(level.id)! - hari >= tunda || level === levels[0];
        const berhasil = sudahCukupLama && r() < 0.4 + a.rajin * 0.5;
        const kondisi = {
          cahaya: r() < 0.15 ? "gelap" : "ok",
          kedekatan: Math.round((0.15 + r() * 0.4) * 100) / 100,
          bising: r() < 0.15,
        };
        await database.query(
          "select record_attempt($1, $2, $3, $4, $5, $6, $7, $8, $9, null, 3)",
          [s.id, level.id, item, berhasil && kemiripan >= 0.5, 1, 4000, Math.round(kemiripan * 10000) / 100,
            starsFor(berhasil, kemiripan), hari % 3 === 0 ? "home" : "school"],
        );
        // Mundurkan waktu percobaan terbaru ke hari itu (record_attempt selalu memakai now()).
        await database.query(
          `update attempts set conditions = $2, created_at = now() - ($3 || ' days')::interval - ($4 || ' minutes')::interval
            where id = (select id from attempts where student_id = $1 order by created_at desc limit 1)`,
          [s.id, JSON.stringify(kondisi), hari, k * 7],
        );
      }
    }

    // Satu tugas aktif per anak.
    const tugas = [["a", "i", "u"], ["e", "o"], ["m", "f"], ["ma", "fa", "wa"]][n % 4];
    await createHomework(teacherId, { studentId: s.id, items: tugas.map((item) => ({ item })), note: "Latihan 10 menit sehari" });
  }
  return true;
}
