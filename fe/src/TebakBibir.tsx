/**
 * Tebak Bibir: anak menonton ilustrasi bibir mengucapkan sesuatu (video tutorial yang sudah ada,
 * tanpa suara), lalu memilih apa yang diucapkan. Melatih MEMAHAMI ucapan orang (membaca bibir),
 * melengkapi Cermin Ajaib yang melatih BERBICARA.
 *
 * Satu ronde = semua latihan di satu level peta, urutan acak. Pengecoh diambil dari level yang sama;
 * isi tiap level peta sudah beda kelompok bentuk bibir (viseme), jadi tidak ada pilihan yang mustahil
 * dibedakan (mis. "ma" vs "pa"). Benar/salah dihitung ulang di server.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { api, urlServer } from './api'

export interface SoalTebak { id: string; label: string }

const PUTAR = 2 // video diputar 2x lalu berhenti; anak bisa menekan "Lihat lagi"

function acak<T>(xs: readonly T[]): T[] {
  const a = [...xs]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j]!, a[i]!]
  }
  return a
}

/** 3 pilihan untuk huruf (vokal, konsonan), 4 untuk suku kata dan kata. */
function buatPilihan(target: SoalTebak, semua: readonly SoalTebak[]) {
  const n = target.label.length > 1 ? 4 : 3
  return acak([target, ...acak(semua.filter((s) => s.id !== target.id)).slice(0, n - 1)])
}

export function TebakBibir({ token, soal, judul, onSelesai }: {
  token: string
  soal: readonly SoalTebak[]
  judul: string
  onSelesai: () => void
}) {
  const [ronde, setRonde] = useState(0) // naik saat "Ulangi" -> urutan & pilihan diacak lagi
  // `ronde` dipakai supaya "Ulangi" mengacak ulang urutan & pilihan.
  const urutan = useMemo(() => acak(soal).map((s) => ({ soal: s, pilihan: buatPilihan(s, soal), ronde })), [soal, ronde])
  const [ke, setKe] = useState(0)
  const [jawaban, setJawaban] = useState<{ id: string; benar: boolean } | null>(null)
  const [skor, setSkor] = useState(0)
  const [pelan, setPelan] = useState(false)
  const video = useRef<HTMLVideoElement>(null)
  const diputar = useRef(0)
  const mulai = useRef(0) // diisi saat soal mulai (efek di bawah)

  const sekarang = urutan[ke]

  // Soal baru: putar dari awal.
  useEffect(() => {
    diputar.current = 0
    mulai.current = performance.now()
    const v = video.current
    if (v) { v.currentTime = 0; void v.play().catch(() => {}) }
  }, [ke, ronde])
  useEffect(() => { if (video.current) video.current.playbackRate = pelan ? 0.6 : 1 }, [pelan, ke])

  function lihatLagi() {
    const v = video.current
    if (!v) return
    diputar.current = 0
    v.currentTime = 0
    void v.play().catch(() => {})
  }

  function pilih(id: string) {
    if (jawaban || !sekarang) return
    const benar = id === sekarang.soal.id
    setJawaban({ id, benar })
    if (benar) setSkor((n) => n + 1)
    // Simpan di server (untuk pantauan guru). Gagal kirim tidak menghentikan latihan.
    void api('/me/quiz', { token, body: { item: sekarang.soal.id, chosen: id, ms: Math.round(performance.now() - mulai.current) } }).catch(() => {})
    if (!benar) lihatLagi() // tunjukkan lagi bibirnya bersama jawaban yang benar
  }

  function lanjut() {
    setJawaban(null)
    setKe((n) => n + 1)
  }

  function ulangi() {
    setKe(0); setSkor(0); setJawaban(null); setRonde((n) => n + 1)
  }

  if (!sekarang) {
    const semua = skor === urutan.length
    return (
      <div className="tb tb-akhir">
        <div className="tb-bintang" aria-hidden="true">{semua ? '★★★' : skor >= urutan.length / 2 ? '★★' : '★'}</div>
        <b>{skor} dari {urutan.length} benar</b>
        <p>{semua ? 'Hebat! Kamu bisa membaca semua bibirnya.' : 'Bagus! Ayo coba lagi supaya makin jago.'}</p>
        <div className="tb-aksi">
          <button className="tb-tombol" onClick={ulangi}>Ulangi</button>
          <button className="tb-tombol utama" onClick={onSelesai}>Selesai</button>
        </div>
      </div>
    )
  }

  return (
    <div className="tb">
      <div className="tb-kepala">
        <span>{judul}</span>
        <span>Soal {ke + 1} dari {urutan.length}</span>
      </div>
      <div className="tb-progres" aria-hidden="true"><i style={{ width: `${(ke / urutan.length) * 100}%` }} /></div>

      <div className="tb-video">
        <video
          key={`${ronde}-${ke}`}
          ref={video}
          src={urlServer(`/tutorial/${encodeURIComponent(sekarang.soal.id)}.mp4`)}
          muted
          playsInline
          autoPlay
          onEnded={() => { if (++diputar.current < PUTAR) lihatLagi() }}
          aria-label="Bibir sedang mengucapkan sesuatu. Tebak apa yang diucapkan."
        />
        <div className="tb-alat">
          <button onClick={lihatLagi}>↻ Lihat lagi</button>
          <button className={pelan ? 'on' : ''} aria-pressed={pelan} onClick={() => setPelan((p) => !p)}>🐢 Pelan</button>
        </div>
      </div>

      <p className="tb-tanya">Bibir mengucapkan apa?</p>
      <div className={`tb-pilihan n${sekarang.pilihan.length}`}>
        {sekarang.pilihan.map((p) => {
          const kelas = !jawaban ? '' : p.id === sekarang.soal.id ? 'benar' : p.id === jawaban.id ? 'salah' : 'redup'
          return (
            <button key={p.id} className={kelas} onClick={() => pilih(p.id)} disabled={!!jawaban}>
              {p.label}
              {kelas === 'benar' && <span aria-label="benar"> ✓</span>}
              {kelas === 'salah' && <span aria-label="salah"> ✗</span>}
            </button>
          )
        })}
      </div>

      {jawaban && (
        <div className={`tb-umpan ${jawaban.benar ? 'benar' : 'salah'}`} role="status">
          <b>{jawaban.benar ? 'Benar! ★' : `Itu tadi "${sekarang.soal.label}"`}</b>
          {!jawaban.benar && <span>Lihat lagi bentuk bibirnya, ya.</span>}
          <button className="tb-tombol utama" onClick={lanjut}>{ke + 1 < urutan.length ? 'Lanjut' : 'Lihat Hasil'}</button>
        </div>
      )}
    </div>
  )
}
