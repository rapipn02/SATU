import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "../src/db";
import { api, bearer, newClass, setupTestDb } from "./helpers";

let db: Db;
beforeAll(async () => {
  db = await setupTestDb();
});

const jawab = (kid: string, body: Record<string, unknown>) => api().post("/api/me/quiz").set(bearer(kid)).send(body);

describe("Tebak Bibir", () => {
  it("benar/salah dihitung server, tersimpan, dan muncul di pantauan guru", async () => {
    const { kid, teacher, student } = await newClass(db);
    expect((await jawab(kid, { item: "t1-a", chosen: "t1-a", ms: 2100 })).body).toEqual({ correct: true, answer: "t1-a" });
    expect((await jawab(kid, { item: "t1-F", chosen: "t1-w" })).body).toEqual({ correct: false, answer: "t1-F" });
    expect((await jawab(kid, { item: "t1-F", chosen: "t1-w" })).status).toBe(201);

    const { rows } = await db.query<{ n: number }>("select count(*)::int as n from lip_quiz where student_id = $1", [student.id]);
    expect(rows[0].n).toBe(3);

    const p = (await api().get("/api/dashboard/class/analytics?days=7").set(bearer(teacher)).expect(200)).body;
    expect(p.students[0].tebak).toEqual({ jawab: 3, benar: 1, akurasi: 33 });
    expect(p.tertukar[0]).toEqual({ item: "f", chosen: "w", jumlah: 2 });
  });

  it("latihan di luar peta ditolak; tanpa login anak ditolak", async () => {
    const { kid, teacher } = await newClass(db);
    expect((await jawab(kid, { item: "zz", chosen: "t1-a" })).status).toBe(400);
    expect((await jawab(kid, { item: "t1-a" })).status).toBe(400);
    expect((await jawab(teacher, { item: "t1-a", chosen: "t1-a" })).status).toBe(403);
  });
});
