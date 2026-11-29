/** Tebak Bibir: jawaban anak atas video bibir (latihan memahami ucapan orang lain). */

import { db } from "../db";
import type { Principal } from "../lib/security";

/** Simpan satu jawaban; benar/salah ditentukan di sini supaya tidak bisa dipalsukan dari browser. */
export async function answerQuiz(student: Principal, input: { item: string; chosen: string; ms?: number }) {
  const correct = input.item === input.chosen;
  await db().query(
    "insert into lip_quiz (student_id, item, chosen, correct, response_ms, source) values ($1, $2, $3, $4, $5, $6)",
    [student.id, input.item, input.chosen, correct, input.ms ?? null, student.src ?? "school"],
  );
  return { correct, answer: input.item };
}
