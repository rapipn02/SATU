/**
 * Usia (tahun) saat sebuah kelompok bunyi biasanya sudah dikuasai anak dengar. Untuk anak Tuli,
 * usia dihitung dari sejak memakai alat bantu dengar/implan ("usia mendengar"), bukan tanggal lahir.
 *
 * Acuan awal (bukan diagnosis): studi pemerolehan fonem anak Indonesia (bilabial & nasal paling awal,
 * velar/alveolar ~4-5 th, frikatif /f s z/ paling akhir ~6 th) dan McLeod & Crowe 2018 (27 bahasa,
 * sebagian besar konsonan dikuasai ~5 th). Kelompok T berisi /r/ yang lebih lambat, jadi diambil 5.
 */
// ponytail: tabel tetap di kode; pindah ke DB per guru kalau guru perlu mengubahnya.
export const USIA_TAHAP: Record<string, number> = {
  a: 3, i: 3, u: 3, e: 3, o: 3,
  M: 3, // m/b/p
  H: 3,
  T: 5, // t d n l r k g
  F: 6, // f/v
  S: 6, // s c z j
};

/** Selisih tahun penuh antara dua tanggal (YYYY-MM-DD atau Date). */
export function usiaTahun(dari: string | Date, sampai: Date = new Date()): number {
  const d = new Date(dari);
  let usia = sampai.getFullYear() - d.getFullYear();
  const belumUlangTahun =
    sampai.getMonth() < d.getMonth() || (sampai.getMonth() === d.getMonth() && sampai.getDate() < d.getDate());
  if (belumUlangTahun) usia--;
  return Math.max(usia, 0);
}

/**
 * Usia mendengar: dari mulai alat bantu dengar kalau ada, kalau tidak dari tanggal lahir.
 * null kalau keduanya kosong (tahap tidak bisa dibandingkan).
 */
export function usiaMendengar(
  s: { birthDate: string | Date | null; hearingAidSince: string | Date | null },
  kini: Date = new Date(),
): { tahun: number; dasar: "alat_dengar" | "lahir" } | null {
  if (s.hearingAidSince) return { tahun: usiaTahun(s.hearingAidSince, kini), dasar: "alat_dengar" };
  if (s.birthDate) return { tahun: usiaTahun(s.birthDate, kini), dasar: "lahir" };
  return null;
}

/** Bunyi yang menurut tahap usia seharusnya sudah dikuasai tetapi belum "sudah_bisa". */
export function bunyiTertinggal(usia: number, status: Record<string, string>): string[] {
  return Object.entries(USIA_TAHAP)
    .filter(([bunyi, batas]) => usia >= batas && status[bunyi] !== "sudah_bisa")
    .map(([bunyi]) => bunyi);
}
