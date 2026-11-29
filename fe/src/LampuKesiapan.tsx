import { KEDEKATAN, type Kesiapan } from './mata'

type Warna = 'hijau' | 'kuning' | 'merah'

/**
 * Ringkas kesiapan jadi string pendek. Dipakai sebagai state React: string yang sama
 * tidak memicu render ulang, jadi aman dipanggil tiap frame.
 */
export function kodeLampu(k: Kesiapan): string {
  const cahaya: Warna = k.cahaya === 'gelap' ? 'merah' : k.cahaya === 'silau' ? 'kuning' : 'hijau'
  const ada = k.posisi !== 'tidak_ada'
  const jarak: Warna = !ada || k.kedekatan < KEDEKATAN.min ? 'merah' : k.kedekatan > KEDEKATAN.maks ? 'kuning' : 'hijau'
  const lurus: Warna = !ada ? 'merah' : k.posisi === 'miring' ? 'kuning' : 'hijau'
  const bising: Warna = k.bising ? 'kuning' : 'hijau'
  const bar = Math.round(Math.min(k.kedekatan / KEDEKATAN.maks, 1) * 10)
  return [cahaya, jarak, lurus, bising, bar].join(',')
}

/** Kondisi yang dikirim ke /attempts untuk "kualitas data" di laporan guru. */
export function kondisiKirim(k: Kesiapan | null) {
  if (!k) return undefined
  return { cahaya: k.cahaya, kedekatan: Math.round(Math.min(k.kedekatan, 2) * 100) / 100, bising: k.bising }
}

const LAMPU = [
  { ikon: '💡', label: { merah: 'Terlalu gelap', kuning: 'Terlalu silau', hijau: 'Cahaya cukup' } },
  { ikon: '📏', label: { merah: 'Mendekat ke kamera', kuning: 'Mundur sedikit', hijau: 'Jarak pas' } },
  { ikon: '🙂', label: { merah: 'Wajah tidak terlihat', kuning: 'Hadap lurus ke kamera', hijau: 'Wajah lurus' } },
  { ikon: '🔊', label: { merah: 'Ruangan bising', kuning: 'Ruangan bising', hijau: 'Ruangan tenang' } },
] as const

/** Empat lampu kondisi + bar kedekatan, di pojok kiri kamera. */
export function LampuKesiapan({ kode }: { kode: string }) {
  if (!kode) return null
  const bagian = kode.split(',')
  const bar = Number(bagian[4])
  const pas = bagian[1] === 'hijau'
  return (
    <div className="lampu-siap" role="status">
      {LAMPU.map((l, i) => {
        const w = bagian[i] as Warna
        return (
          <span key={l.ikon} className={`lampu ${w}`} title={l.label[w]} aria-label={l.label[w]}>
            {l.ikon}
            {w !== 'hijau' && <small>{l.label[w]}</small>}
          </span>
        )
      })}
      <span className="bar-dekat" aria-hidden>
        <span className={pas ? 'pas' : ''} style={{ width: `${bar * 10}%` }} />
      </span>
    </div>
  )
}
