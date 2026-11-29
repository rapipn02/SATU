import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "../src/db";
import { api, attempt, bearer, FAILED, newClass, ONE_STAR, setupTestDb } from "./helpers";

let db: Db;
beforeAll(async () => {
  db = await setupTestDb();
});

const pantau = async (teacher: string) =>
  (await api().get("/api/dashboard/class/analytics?days=7").set(bearer(teacher)).expect(200)).body;

describe("pantauan sekelas", () => {
  it("lama di level: dari latihan pertama sampai pertama dapat bintang; tren harian 7 hari", async () => {
    const { kid, teacher, student } = await newClass(db);
    await attempt(kid, { itemId: "t1-a", ...FAILED });
    await attempt(kid, { itemId: "t1-a", ...ONE_STAR });
    // mundurkan: gagal 5 hari lalu, berhasil 2 hari lalu -> 3 hari di level 1
    await db.query(
      `update attempts set created_at = now() - (case when stars = 0 then 5 else 2 end || ' days')::interval where student_id = $1`,
      [student.id],
    );

    const p = await pantau(teacher);
    expect(p.daily).toHaveLength(7);
    expect(p.daily.reduce((n: number, d: { attempts: number }) => n + d.attempts, 0)).toBe(2);
    const anak = p.students.find((s: { id: string }) => s.id === student.id);
    expect(anak).toMatchObject({ attempts: 2, correct: 1 });
    expect(anak.levels[0]).toMatchObject({ levelId: "level-1", status: "tuntas", hari: 3, jam: 72, attempts: 2 });
    expect(p.levels[0]).toMatchObject({ levelId: "level-1", tuntas: 1, rataHariTuntas: 3, rataJamTuntas: 72 });
    expect(Object.keys(anak.bunyi)).toContain("a");
    expect(anak.statusBunyi.a).toEqual(expect.any(String));
    expect(p.peta.map((h: { nama: string }) => h.nama)).toEqual(["Huruf Vokal", "Huruf Konsonan", "Suku Kata", "Kata 2 Suku Kata"]);
    expect(p.peta[0].items.map((i: { text: string }) => i.text)).toEqual(["a", "i", "u", "e", "o"]);
    expect(anak.petaItem["t1-a"]).toEqual({ stars: 1, attempts: 2 }); // gagal lalu 1 bintang
    expect(anak.petaItem["t1-i"]).toEqual({ stars: 0, attempts: 0 });
  });

  it("perlu perhatian: belum pernah latihan, tidak latihan 3+ hari, macet 7+ hari di satu level", async () => {
    const { kid, teacher, student } = await newClass(db);
    expect((await pantau(teacher)).students[0].perhatian).toEqual(["Belum pernah latihan"]);

    await attempt(kid, { itemId: "t1-a", ...FAILED });
    await db.query("update attempts set created_at = now() - interval '8 days' where student_id = $1", [student.id]);
    const p = await pantau(teacher);
    expect(p.students[0].perhatian).toEqual(["Tidak latihan 8 hari", expect.stringMatching(/^8 hari di /)]);
    expect(p.students[0].levelSekarang).toMatchObject({ status: "berjalan" });
    expect(p.summary.needAttention).toBe(1);
  });
});
