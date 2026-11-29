/**
 * Backend lokal untuk dicoba di laptop: database PGlite di folder .data/satu (BUKAN Supabase),
 * migrasi otomatis, dan data demo diisi saat pertama kali jalan.
 *   npm run dev:lokal          hapus folder .data untuk mulai dari awal
 */
import { writeFileSync } from "node:fs";

process.env.DATABASE_URL = "pglite:.data/satu"; // menang atas .env (dotenv tidak menimpa env yang sudah ada)
process.env.PORT = "3001"; // 3000 biasanya dipakai backend biasa (DB Supabase)

const { createApp } = await import("../src/app");
const { config } = await import("../src/config");
const { setDb } = await import("../src/db");
const { openDb } = await import("../src/db-open");
const { signToken } = await import("../src/lib/security");
const { DEMO_GURU, DEMO_PIN, DEMO_SANDI, seedDemo } = await import("./seed-demo");

const database = await openDb(config.DATABASE_URL);
setDb(database);
if (await seedDemo(database)) console.log("[db lokal] data demo dibuat");

// Token laptop kelas (web anak) untuk Kelas A, ditulis ke .env lokal web (diabaikan git).
const { rows } = await database.query<{ id: string }>(
  "select c.id from classrooms c join teachers t on t.id = c.teacher_id where t.email = $1 and c.name = 'Kelas A'",
  [DEMO_GURU],
);
writeFileSync("../fe/.env.development.local", `VITE_API_URL=http://localhost:${config.PORT}/api\nVITE_DEVICE_TOKEN=${signToken({ id: rows[0].id, role: "device" })}\n`);

createApp().listen(config.PORT, (err?: Error) => {
  if (err) throw err;
  console.log(`
RupaKata lokal jalan di http://localhost:${config.PORT}/api  (DB: .data/satu)
  Guru     : ${DEMO_GURU} / ${DEMO_SANDI}            -> http://localhost:5173/guru
  Orang tua: ortu.andi@satu.test / ${DEMO_SANDI}     -> http://localhost:5173/ortu  (juga budi, citra, ... hana)
  Anak     : pilih nama, PIN gambar ${DEMO_PIN.join("-")}             -> http://localhost:5173/
Jalankan web: cd ../fe && npm run dev  (restart kalau .env.development.local baru dibuat)`);
});
