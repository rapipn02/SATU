import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "../src/db";
import { bunyiTertinggal, usiaMendengar, usiaTahun } from "../src/lib/tahap-bunyi";
import { api, attempt, bearer, newClass, setupTestDb, THREE_STARS } from "./helpers";

let db: Db;
beforeAll(async () => {
  db = await setupTestDb();
});

describe("tahap usia mendengar", () => {
  it("usia penuh: belum ulang tahun = belum bertambah", () => {
    const kini = new Date("2026-11-28");
    expect(usiaTahun("2020-11-28", kini)).toBe(6);
    expect(usiaTahun("2020-11-29", kini)).toBe(5);
  });

  it("alat bantu dengar didahulukan daripada tanggal lahir; kosong = null", () => {
    const kini = new Date("2026-11-28");
    expect(usiaMendengar({ birthDate: "2018-01-01", hearingAidSince: "2023-01-01" }, kini)).toEqual({ tahun: 3, dasar: "alat_dengar" });
    expect(usiaMendengar({ birthDate: "2018-01-01", hearingAidSince: null }, kini)).toEqual({ tahun: 8, dasar: "lahir" });
    expect(usiaMendengar({ birthDate: null, hearingAidSince: null }, kini)).toBeNull();
  });

  it("bunyi tertinggal = sudah waktunya menurut usia tapi belum sudah_bisa", () => {
    const status = { a: "sudah_bisa", i: "sudah_bisa", u: "hampir_bisa", e: "sudah_bisa", o: "sudah_bisa", M: "sedang_dilatih", T: "belum_dilatih", S: "belum_dilatih" };
    expect(bunyiTertinggal(3, status).sort()).toEqual(["H", "M", "u"]);
    expect(bunyiTertinggal(5, status)).toContain("T");
    expect(bunyiTertinggal(5, status)).not.toContain("S");
  });
});

describe("kondisi latihan & detail guru", () => {
  it("kondisi tersimpan di percobaan; detail guru membawa usia mendengar dan kualitas data", async () => {
    const { kid, teacher, student } = await newClass(db);
    await api().patch(`/api/students/${student.id}`).set(bearer(teacher)).send({ hearingAidSince: "2022-01-01" }).expect(200);

    await attempt(kid, { itemId: "t1-a", ...THREE_STARS, kondisi: { cahaya: "ok", kedekatan: 0.4, bising: false } });
    await attempt(kid, { itemId: "t1-a", ...THREE_STARS, kondisi: { cahaya: "gelap", kedekatan: 0.4, bising: false } });
    await attempt(kid, { itemId: "t1-a", ...THREE_STARS }); // klien lama: tanpa kondisi

    const { rows } = await db.query<{ conditions: unknown }>(
      "select conditions from attempts where student_id = $1 order by created_at",
      [student.id],
    );
    expect(rows.map((r) => r.conditions)).toEqual([
      { cahaya: "ok", kedekatan: 0.4, bising: false },
      { cahaya: "gelap", kedekatan: 0.4, bising: false },
      null,
    ]);

    const detail = (await api().get(`/api/dashboard/students/${student.id}`).set(bearer(teacher)).expect(200)).body;
    expect(detail.usiaMendengar).toMatchObject({ dasar: "alat_dengar" });
    expect(detail.kualitasData).toEqual({ persenLayak: 50, dicatat: 2 });
    expect(Array.isArray(detail.bunyiTertinggal)).toBe(true);
  });

  it("laporan PDF tetap terbuat dengan bagian tahap usia", async () => {
    const { teacher } = await newClass(db);
    const res = await api().get("/api/dashboard/class/report.pdf").set(bearer(teacher)).buffer(true);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("pdf");
  });

  it("kondisi tidak valid ditolak", async () => {
    const { kid } = await newClass(db);
    expect((await attempt(kid, { itemId: "t1-a", ...THREE_STARS, kondisi: { cahaya: "redup", kedekatan: 0.4, bising: false } })).status).toBe(400);
  });
});
