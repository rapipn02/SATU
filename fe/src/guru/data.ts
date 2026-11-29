import { useCallback, useEffect, useState } from 'react'

export interface Kelas { id: string; name: string; studentCount?: number }
export interface SesiGuru { token: string; nama: string; email: string; kelas: Kelas[] }
export type ApiGuru = <T>(path: string, opts?: { method?: string; body?: unknown }) => Promise<T>

export type Status = 'sudah_bisa' | 'hampir_bisa' | 'sedang_dilatih' | 'belum_dilatih'

/** Kode bunyi ML -> [label pendek, nama lengkap]. */
export const LABEL: Record<string, [string, string]> = {
  M: ['m', 'm / b / p'], F: ['f', 'f / v'], H: ['h', 'h'], S: ['s', 'desis: s, c, z, j'], T: ['t', 'huruf lidah: t, d, n, l, r, k, g'],
}
export const namaBunyi = (s: string) => LABEL[s]?.[1] ?? s
export const ARTI: Record<Status, string> = { sudah_bisa: 'Sudah bisa', hampir_bisa: 'Hampir bisa', sedang_dilatih: 'Sedang dilatih', belum_dilatih: 'Belum dilatih' }

/** Ambil data sekali (dan saat `muat` berubah); `ulang()` memuat lagi. */
export function useMuat<T>(muat: () => Promise<T>, gagal: (e: unknown) => void) {
  const [data, setData] = useState<T | null>(null)
  const ulang = useCallback(() => { muat().then(setData).catch(gagal) }, [muat, gagal])
  useEffect(ulang, [ulang])
  return [data, ulang] as const
}

/**
 * PIN gambar anak hanya disimpan sebagai hash di server, jadi tidak bisa ditampilkan lagi. Supaya guru
 * bisa memberi tahu anak yang lupa, PIN yang dibuat/di-reset di perangkat ini diingat di perangkat ini.
 */
// ponytail: hanya di browser guru ini; perangkat lain melihat "reset PIN" sebagai jalan keluar.
const KUNCI_PIN = 'satu.guru.pin'
export function pinTersimpan(id: string): number[] | null {
  try { return (JSON.parse(localStorage.getItem(KUNCI_PIN) ?? '{}') as Record<string, number[]>)[id] ?? null } catch { return null }
}
export function simpanPin(id: string, pin: number[]) {
  try {
    const semua = JSON.parse(localStorage.getItem(KUNCI_PIN) ?? '{}') as Record<string, number[]>
    localStorage.setItem(KUNCI_PIN, JSON.stringify({ ...semua, [id]: pin }))
  } catch { /* penyimpanan diblokir */ }
}

/** "hari ini", "kemarin", "3 hari lalu", "belum pernah". */
export function kapan(iso: string | null): string {
  if (!iso) return 'belum pernah'
  const hari = (d: Date) => Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 86400000)
  const selisih = hari(new Date()) - hari(new Date(iso))
  return selisih <= 0 ? 'hari ini' : selisih === 1 ? 'kemarin' : `${selisih} hari lalu`
}

/** Foto dari kamera/galeri diperkecil jadi JPEG 256 px (data URL), di bawah batas 700 KB backend. */
export function fotoKecil(file: File): Promise<string> {
  return new Promise((selesai, gagal) => {
    const img = new Image()
    img.onload = () => {
      const skala = 256 / Math.max(img.width, img.height, 1)
      const k = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * skala), height: Math.round(img.height * skala) })
      k.getContext('2d')!.drawImage(img, 0, 0, k.width, k.height)
      URL.revokeObjectURL(img.src)
      selesai(k.toDataURL('image/jpeg', 0.8))
    }
    img.onerror = () => gagal(new Error('Gambar tidak bisa dibaca'))
    img.src = URL.createObjectURL(file)
  })
}
