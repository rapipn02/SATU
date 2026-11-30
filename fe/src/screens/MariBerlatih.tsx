import { useEffect, useRef, useState } from 'react'
import { api, urlServer, type AttemptResult, type LevelItem } from '../api'
import { gambarCermin, rasioDariTitik, RASIO_MULUT_BAWAAN } from '../cermin'
import { AMBANG_BAWAAN, bacaModel, layakDipakai, TEKS_PETUNJUK, type Bunyi, type Fitur, type Keadaan, type Kesiapan, type Mata, type Petunjuk } from '../mata'
import { getMata } from '../mata-session'
import { kodeLampu, kondisiKirim, LampuKesiapan } from '../LampuKesiapan'

type Pesan = { teks: string; jenis: 'info' | 'baik' | 'ulang' } | null

const SUARA_PETUNJUK: Record<string, string> = {
  bersuara: 'Bentuk sudah pas, sekarang keluarkan suaramu',
  hembuskan: 'Bentuk sudah pas, sekarang hembuskan napas',
  desiskan: 'Bentuk sudah pas, sekarang desiskan suaranya',
}
const NAPAS: readonly Bunyi[] = ['H', 'S']

function teksPetunjuk(k: Keadaan | null): string {
  if (!k) return ''
  if (k.status === 'jeda') return 'Wajahmu tidak terlihat. Hadap kamera, jangan tutupi mulut.'
  if (k.cocok && !k.petunjuk) return 'Pas! Tahan terus…'
  if (!k.petunjuk) return ''
  return SUARA_PETUNJUK[k.petunjuk] ?? TEKS_PETUNJUK[k.petunjuk as Petunjuk] ?? ''
}

const KESALAHAN: Record<Petunjuk, string> = {
  buka_lebar: 'mulutmu kurang terbuka lebar',
  buka_sedikit: 'mulutmu belum cukup terbuka',
  buka_mulut: 'mulutmu belum cukup terbuka',
  tutup_sedikit: 'mulutmu terlalu terbuka',
  jangan_bulatkan: 'bibirmu terlalu bulat',
  tarik_samping: 'bibirmu kurang melebar ke samping',
  kerucutkan: 'bibirmu kurang mengerucut',
  bulatkan: 'bibirmu kurang bulat',
  rapatkan: 'bibirmu belum rapat',
  gigi_ke_bibir: 'gigi atasmu belum menempel di bibir bawah',
  gigi_rapat: 'gigimu belum rapat',
}

export type Hitung = { jeda: number; bentuk: number; suara: number }

/** Pesan saat akurasi di bawah 50%: apa kesalahannya dan cara memperbaikinya (tanpa pop up bintang). */
export function ceritaGagal(akurasi: number, hitung: Hitung, petunjuk: Record<string, number>, bunyi: Bunyi | null): string {
  // Gagal bisa karena akurasi < 50% ATAU target belum tercapai (mis. "h" tanpa hembusan napas).
  const awal = akurasi < 50
    ? `✗ Akurasimu ${akurasi}%, belum mencapai 50%, jadi belum dapat bintang. `
    : `✗ Akurasimu ${akurasi}%, tapi bunyinya belum selesai, jadi belum dapat bintang. `
  const [dominan] = (Object.entries(hitung) as [keyof Hitung, number][]).sort((a, b) => b[1] - a[1])[0]
  if (dominan === 'jeda' && hitung.jeda > 0) {
    return `${awal}Kesalahan: wajahmu tidak terlihat kamera. Perbaikan: hadap kamera dan jangan tutupi mulut. Ayo ulangi!`
  }
  if (dominan === 'suara' && hitung.suara > 0) {
    const napas = NAPAS.includes(bunyi as Bunyi)
    return `${awal}Kesalahan: bentuk bibirmu sudah benar tapi ${napas ? 'hembusan napasnya' : 'suaramu'} belum terdengar. Perbaikan: ${napas ? 'hembuskan napas' : 'ucapkan lebih keras'} sambil menahan bentuk bibir. Ayo ulangi!`
  }
  const teratas = Object.entries(petunjuk).sort((a, b) => b[1] - a[1])[0]?.[0] as Petunjuk | undefined
  if (teratas && KESALAHAN[teratas]) {
    return `${awal}Kesalahan: ${KESALAHAN[teratas]}. Perbaikan: ${TEKS_PETUNJUK[teratas].toLowerCase()}. Ayo ulangi!`
  }
  return `${awal}Kesalahan: bentuk bibirmu belum sesuai target. Perbaikan: samakan titik bibirmu dengan garis biru dan ikuti panah kuning. Ayo ulangi!`
}

// SEMENTARA (ruangan hackathon bising): syarat suara dimatikan, hanya bentuk bibir yang dinilai.
// Memakai opsi `tanpaSuara` bawaan Mata; false = mikrofon ikut menilai suara/napas (web siswa).
export const TANPA_SUARA = false

// Buka dengan ?debug di URL untuk melihat angka bibir mentah dari kamera (selisih dari wajah netral).
const DEBUG = typeof location !== "undefined" && location.search.includes("debug")

// Rasio lebar mulut / jarak mata diukur sekali saat kalibrasi; dipakai lagi di latihan berikutnya.
let rasioTersimpan = RASIO_MULUT_BAWAAN

export function MariBerlatih({ token, items, onBack }: { token: string; items: LevelItem[]; onBack: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const kanvas = useRef<HTMLCanvasElement>(null)
  const mataRef = useRef<Mata | null>(null)
  const batal = useRef<() => void>(() => {})
  const targetRef = useRef<Bunyi | null>(null)
  const keadaanRef = useRef<Keadaan | null>(null)
  const kesiapanRef = useRef<Kesiapan | null>(null)
  const [siap, setSiap] = useState(false)
  const [mic, setMic] = useState(true)
  const [sibuk, setSibuk] = useState(false)
  const [ke, setKe] = useState(0)
  const [keadaan, setKeadaan] = useState<Keadaan | null>(null)
  const [kemiripan, setKemiripan] = useState(0)
  const [fitur, setFitur] = useState<Fitur | null>(null)
  const [suara, setSuara] = useState(0) // kenyaringan / ambang, 1 = cukup keras
  const [bunyiDebug, setBunyiDebug] = useState('')
  const [lampu, setLampu] = useState('')
  const [pesan, setPesan] = useState<Pesan>(null)
  const [berhasil, setBerhasil] = useState<{ bintang: number; akurasi: number; poin: number } | null>(null)

  const item = items[ke]

  // Kamera langsung menyala saat halaman dibuka; titik bibir digambar tiap frame (tanpa state React).
  useEffect(() => {
    let hidup = true
    let lepas = () => {}
    ;(async () => {
      try {
        const mata = await getMata()
        if (!hidup) return
        mataRef.current = mata
        await mata.mulaiKamera(video.current!)
        lepas = mata.padaFrame((f) => {
          if (kanvas.current && video.current) {
            gambarCermin(kanvas.current, video.current, {
              titik: f.titik, target: targetRef.current, keadaan: keadaanRef.current, rasioMulut: rasioTersimpan,
            })
          }
          if (DEBUG) {
            setFitur(f.fitur)
            setBunyiDebug(`rms ${f.rms.toFixed(4)} (napas>${f.ambangNapas.toFixed(4)} suara>${f.ambangSuara.toFixed(4)})\nzcr ${f.zcr.toFixed(3)}  napas ${f.napas ? 'YA' : '-'}`)
          }
          // Untuk "h"/desis, bar diukur terhadap ambang napas supaya garis batasnya jujur.
          const ambang = NAPAS.includes(targetRef.current as Bunyi) ? f.ambangNapas : f.ambangSuara
          setSuara(ambang > 0 ? Math.min(2, f.rms / ambang) : 0)
          setLampu(kodeLampu(f.kesiapan))
          kesiapanRef.current = f.kesiapan
        })
        const tersimpan = await api<{ model: unknown }>('/me/calibration', { token }).catch(() => ({ model: null }))
        const model = bacaModel(tersimpan.model)
        mata.model = layakDipakai(model) ? model : null
        mata.aturPercobaan({ tanpaSuara: TANPA_SUARA })
        if (hidup) { setMic(mata.mikrofonAktif); setSiap(true) }
      } catch {
        if (hidup) setPesan({ teks: 'Kamera tidak bisa dipakai. Izinkan kamera dan mikrofon.', jenis: 'ulang' })
      }
    })()
    return () => {
      hidup = false
      lepas()
      batal.current()
      void mataRef.current?.berhenti()
    }
  }, [token])

  async function kalibrasi(mata: Mata): Promise<boolean> {
    setPesan({ teks: 'Diam sebentar, mulut tertutup…', jenis: 'info' })
    const rasio: number[] = []
    const lepas = mata.padaFrame((f) => { const r = rasioDariTitik(f.titik); if (r) rasio.push(r) })
    const k = await mata.kalibrasi()
    lepas()
    if (!k.ok) {
      setPesan({ teks: k.alasan === 'mulut_terbuka' ? 'Tutup mulutmu dulu, lalu tekan Coba.' : 'Wajahmu belum terlihat jelas. Coba lagi.', jenis: 'ulang' })
      return false
    }
    if (rasio.length) rasioTersimpan = rasio.sort((a, b) => a - b)[Math.floor(rasio.length / 2)]
    return true
  }

  async function coba() {
    const mata = mataRef.current
    if (!mata || !item || sibuk) return
    setSibuk(true)
    setPesan(null)
    // Hitung alasan paling sering selama percobaan, untuk pesan gagal yang jelas.
    const hitung: Hitung = { jeda: 0, bentuk: 0, suara: 0 }
    const petunjukHitung: Record<string, number> = {}
    try {
      if (!mata.terkalibrasi && !(await kalibrasi(mata))) return
      setPesan(null)
      targetRef.current = item.urutan[0] as Bunyi
      const run = mata.percobaan(item.urutan as Bunyi[], (k) => {
        keadaanRef.current = k
        targetRef.current = k.target ?? targetRef.current
        setKeadaan(k)
        setKemiripan(k.kemiripan)
        if (k.status === 'jeda') hitung.jeda++
        else if (!k.cocok) {
          hitung.bentuk++
          if (k.petunjuk) petunjukHitung[k.petunjuk] = (petunjukHitung[k.petunjuk] ?? 0) + 1
        } else if (k.petunjuk) hitung.suara++
      })
      batal.current = run.batal
      const hasil = await run.hasil
      if (!hasil) return
      setKemiripan(hasil.kemiripan)
      const res = await api<AttemptResult>('/attempts', {
        token,
        body: { itemId: item.id, berhasil: hasil.berhasil, langkah_tercapai: hasil.langkah_tercapai, durasi_ms: hasil.durasi_ms, kemiripan: hasil.kemiripan, kondisi: kondisiKirim(kesiapanRef.current) },
      })
      if (res.correct) {
        // Benar = sampai ke bentuk target DAN akurasi rata-rata minimal 50% (dihitung server).
        if (mata.model) void api('/me/calibration', { token, method: 'PUT', body: mata.model }).catch(() => {})
        setBerhasil({ bintang: res.stars, akurasi: res.accuracy, poin: res.pointsEarned })
      } else {
        // Di bawah 50%: tanpa pop up dan tanpa bintang; sebutkan kesalahan dan perbaikannya.
        setPesan({ teks: ceritaGagal(res.accuracy, hitung, petunjukHitung, targetRef.current), jenis: 'ulang' })
      }
    } catch (e) {
      setPesan({ teks: (e as Error).message, jenis: 'ulang' })
    } finally {
      keadaanRef.current = null
      targetRef.current = null
      setKeadaan(null)
      setSibuk(false)
    }
  }

  function ulangi() {
    setBerhasil(null)
    setTimeout(coba, 0)
  }

  function lanjut() {
    setBerhasil(null)
    if (ke + 1 < items.length) setKe(ke + 1)
    else onBack() // latihan terakhir di level ini selesai
  }

  const napas = keadaan?.target ? NAPAS.includes(keadaan.target) : false
  const bunyiOk = keadaan ? (keadaan.cocok ? !keadaan.petunjuk : keadaan.suara) : false

  return (
    <div className="page latih">
      <div className="bar-atas tengah">
        <button className="kembali garis" onClick={onBack} aria-label="Kembali">←</button>
        <h1 className="title">MARI BERLATIH</h1>
      </div>

      {berhasil && <PopupBerhasil {...berhasil} onUlangi={ulangi} onLanjut={lanjut} />}

      <div className="latih-grid">
        <div className="latih-kiri">
          <div className="kartu-emas cermin">
            <div className="kartu-judul">
              Cermin Ajaib
              <span className={`titik-rekam ${sibuk ? 'aktif' : ''}`} />
            </div>
            <div className="kartu-putih layar-cermin">
              <video ref={video} playsInline muted />
              <canvas ref={kanvas} className="lapisan-bibir" />
              {item && <span className="target-kata">{item.text}</span>}
              <LampuKesiapan kode={lampu} />

              {keadaan && (
                <div className="status-latih">
                  <span className={`cek ${keadaan.cocok ? 'ya' : 'tidak'}`}>{keadaan.cocok ? '✓' : '✗'} Bentuk</span>
                  {!TANPA_SUARA && <span className={`cek ${bunyiOk ? 'ya' : 'tidak'}`}>{bunyiOk ? '✓' : '✗'} {napas ? 'Napas' : 'Suara'}</span>}
                  <span className="tahan">
                    Tahan
                    <span className="tahan-bar"><span style={{ width: `${Math.round(keadaan.progres * 100)}%` }} /></span>
                  </span>
                  {keadaan.jumlahLangkah > 1 && <span className="cek">Bunyi {Math.min(keadaan.langkah + 1, keadaan.jumlahLangkah)}/{keadaan.jumlahLangkah}</span>}
                </div>
              )}
              {keadaan && <div className="petunjuk-latih">{teksPetunjuk(keadaan)}</div>}

              {!siap && !pesan && <span className="pesan info">Menyalakan kamera…</span>}
              {pesan && <span className={`pesan ${pesan.jenis}`}>{pesan.teks}</span>}
              {DEBUG && (
                <pre className="debug-fitur">{fitur ? `rahang ${fitur.rahang.toFixed(2)}
bulat  ${fitur.bulat.toFixed(2)}
lebar  ${fitur.lebar.toFixed(2)}
tekan  ${fitur.tekan.toFixed(2)}
celah  ${fitur.celah.toFixed(3)}
gulung ${(fitur.gulung ?? 0).toFixed(2)}` : "wajah tidak terbaca"}{`

o: bulat>=${AMBANG_BAWAAN.o.bulatMin} rahang ${AMBANG_BAWAAN.o.rahangMin}-${AMBANG_BAWAAN.o.rahangMaks}
u: bulat>=${AMBANG_BAWAAN.u.bulatMin} rahang<${AMBANG_BAWAAN.u.rahangMaks}

${bunyiDebug}`}</pre>
              )}
              {!TANPA_SUARA && siap && !mic && <span className="peringatan-mic">Mikrofon tidak aktif: suara tidak bisa dinilai.</span>}
            </div>
          </div>
          <div className="latih-tombol">
            <button className="tombol-garis" onClick={coba} disabled={!siap || sibuk}>Coba</button>
            <button className="tombol-garis" onClick={onBack}>Selesai</button>
          </div>
        </div>

        <div className="kartu-emas tutorial">
          <div className="kartu-judul">Tutorial</div>
          <div className="kartu-putih kotak-tutorial">
            {item?.tutorialUrl && (
              // key: video diganti saat pindah latihan; tanpa suara supaya boleh diputar otomatis.
              <video key={item.id} className="video-tutorial" src={urlServer(item.tutorialUrl)} autoPlay loop muted playsInline />
            )}
          </div>
          <div className="kartu-putih kotak-mirip">
            <span>Kemiripan {Math.round(kemiripan * 100)}%</span>
            <div className="geser" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(kemiripan * 100)}>
              <div className="geser-isi" style={{ width: `${Math.round(kemiripan * 100)}%` }} />
              <div className="geser-kenop" style={{ left: `${Math.round(kemiripan * 100)}%` }} />
            </div>
            {!TANPA_SUARA && (
              <>
                <span>Suara</span>
                <div className="geser">
                  <div className={`geser-isi ${suara >= 1 ? 'cukup' : ''}`} style={{ width: `${Math.round((suara / 2) * 100)}%` }} />
                  <div className="garis-ambang" title="Batas cukup keras" />
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

function PopupBerhasil({
  bintang, akurasi, poin, onUlangi, onLanjut,
}: { bintang: number; akurasi: number; poin: number; onUlangi: () => void; onLanjut: () => void }) {
  return (
    <div className="popup-latar" role="dialog" aria-modal="true" aria-label="Berhasil">
      {/* Filter yang membuat tepi kartu kuning bergelombang seperti di desain. */}
      <svg width="0" height="0" aria-hidden="true">
        <filter id="gelombang"><feTurbulence type="turbulence" baseFrequency="0.035" numOctaves="2" seed="3" result="n" /><feDisplacementMap in="SourceGraphic" in2="n" scale="9" /></filter>
      </svg>
      <div className="popup">
        <div className="popup-tepi" />
        <div className="popup-isi">
          <b className="popup-judul">Selamat</b>
          <div className="popup-bintang">
            {[1, 2, 3].map((n) => <span key={n} className={n <= bintang ? 'penuh' : ''}>★</span>)}
          </div>
          <span className="popup-akurasi">Akurasi {akurasi}%</span>
          <span className="popup-poin">{poin} poin</span>
          <div className="popup-aksi">
            <button onClick={onUlangi}>Ulangi</button>
            <button onClick={onLanjut}>Lanjut</button>
          </div>
        </div>
      </div>
    </div>
  )
}
