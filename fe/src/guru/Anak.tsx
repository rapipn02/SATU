import { useCallback, useState } from 'react'
import type { Grafik } from '../ortu/data'
import { GrafikAkurasi } from '../grafik'
import { Bar, Header, IkonChevron, Kartu, Popup, Tombol, type DataToast } from '../ortu/ui'
import { PIN_IMAGES, PIN_NUMBERS } from '../pin'
import { ARTI, fotoKecil, kapan, namaBunyi, pinTersimpan, simpanPin, useMuat, type ApiGuru, type Kelas, type Status } from './data'

/** Tab "Anak": Kelas Saya -> Kelas -> Anak -> Report / Kendali Manual, plus Tambah Kelas/Anak dan PIN. */

export type LayarAnak =
  | { j: 'kelasSaya' }
  | { j: 'kelas'; kelas: Kelas }
  | { j: 'tambahAnak'; kelas: Kelas }
  | { j: 'buatPin'; kelas: Kelas; anak: AnakBaru }
  | { j: 'ditambahkan'; nama: string; link: string; wa: string | null }
  | { j: 'anak'; id: string }
  | { j: 'report'; id: string }
  | { j: 'kendali'; id: string }
  | { j: 'resetPin'; id: string; nama: string }
  | { j: 'terkunci' }

interface AnakBaru { nickname: string; parentWhatsapp?: string; photoUrl?: string }

type Umum = { apiG: ApiGuru; gagal: (e: unknown) => void; toast: (t: DataToast) => void; buka: (l: LayarAnak) => void; kembali: () => void; ganti: (l: LayarAnak, buang?: number) => void }

export function TabAnak({ layar, ...u }: Umum & { layar: LayarAnak }) {
  switch (layar.j) {
    case 'kelasSaya': return <KelasSaya {...u} />
    case 'kelas': return <DaftarKelas {...u} kelas={layar.kelas} />
    case 'tambahAnak': return <TambahAnak {...u} kelas={layar.kelas} />
    case 'buatPin': return <BuatPinAnakBaru {...u} kelas={layar.kelas} anak={layar.anak} />
    case 'ditambahkan': return <Ditambahkan {...u} {...layar} />
    case 'anak': return <DetailAnak {...u} id={layar.id} />
    case 'report': return <Report {...u} id={layar.id} />
    case 'kendali': return <Kendali {...u} id={layar.id} />
    case 'resetPin': return <ResetPin {...u} id={layar.id} nama={layar.nama} />
    case 'terkunci': return <Terkunci {...u} />
  }
}

// ------------------------------------------------------------------ kartu baris (judul + subjudul + panah)

function Baris({ judul, sub, onClick, ikon }: { judul: string; sub?: string; onClick: () => void; ikon?: React.ReactNode }) {
  return (
    <Kartu onClick={onClick} className="g-baris">
      <div className="m-baris">
        {ikon && <span className="g-ikon-kotak">{ikon}</span>}
        <div className="g-baris-teks">
          <b>{judul}</b>
          {sub && <span>{sub}</span>}
        </div>
        <IkonChevron />
      </div>
    </Kartu>
  )
}

// ------------------------------------------------------------------ Kelas Saya + Tambah Kelas

function KelasSaya({ apiG, gagal, buka, toast }: Umum) {
  const [kelas, ulang] = useMuat(useCallback(() => apiG<Kelas[]>('/classrooms'), [apiG]), gagal)
  const [tambah, setTambah] = useState<string | null>(null)

  async function simpan() {
    const nama = tambah?.trim()
    if (!nama) return
    try {
      await apiG('/classrooms', { body: { name: nama } })
      setTambah(null)
      toast({ judul: 'Kelas Ditambahkan', pesan: `${nama} siap diisi anak.` })
      ulang()
    } catch (e) { gagal(e) }
  }

  return (
    <Header judul="Kelas Saya">
      {!kelas ? <p className="m-teks">Memuat…</p> : kelas.map((k) => (
        <Baris key={k.id} judul={k.name} sub={`${k.studentCount ?? 0} anak`} onClick={() => buka({ j: 'kelas', kelas: k })} />
      ))}
      <div className="m-bawah">
        <Tombol onClick={() => setTambah('')}>Tambah Kelas</Tombol>
      </div>
      {tambah !== null && (
        <Popup judul="Tambah Kelas">
          <form className="g-popup-form" onSubmit={(e) => { e.preventDefault(); void simpan() }}>
            <input autoFocus value={tambah} onChange={(e) => setTambah(e.target.value)} placeholder="Contoh: Kelas B" maxLength={50} aria-label="Nama kelas" />
            <Tombol type="submit" disabled={!tambah.trim()}>Simpan</Tombol>
            <Tombol sekunder onClick={() => setTambah(null)}>Batal</Tombol>
          </form>
        </Popup>
      )}
    </Header>
  )
}

interface Ringkas { id: string; nickname: string; isLocked: boolean; lastPracticeAt: string | null }

function DaftarKelas({ apiG, gagal, buka, kembali, kelas }: Umum & { kelas: Kelas }) {
  const [data] = useMuat(useCallback(() => apiG<{ students: Ringkas[] }>(`/dashboard/class?classroomId=${kelas.id}`), [apiG, kelas.id]), gagal)
  return (
    <Header judul={kelas.name} onKembali={kembali}>
      {!data ? <p className="m-teks">Memuat…</p> : !data.students.length ? (
        <Kartu><p className="m-teks">Belum ada anak di kelas ini.</p></Kartu>
      ) : data.students.map((a) => (
        <Baris key={a.id} judul={a.nickname} sub={a.isLocked ? 'Profil terkunci' : `Sesi terakhir ${kapan(a.lastPracticeAt)}`} onClick={() => buka({ j: 'anak', id: a.id })} />
      ))}
      <div className="m-bawah">
        <Tombol onClick={() => buka({ j: 'tambahAnak', kelas })}>Tambah Anak</Tombol>
      </div>
    </Header>
  )
}

// ------------------------------------------------------------------ Tambah Anak -> Buat Pin -> Anak Ditambahkan

function TambahAnak({ kembali, buka, gagal, kelas }: Umum & { kelas: Kelas }) {
  const [nama, setNama] = useState('')
  const [wa, setWa] = useState('')
  const [foto, setFoto] = useState<string | null>(null)

  async function pilihFoto(file?: File) {
    if (!file) return
    try { setFoto(await fotoKecil(file)) } catch (e) { gagal(e) }
  }

  return (
    <Header judul="Tambah Anak" onKembali={kembali}>
      <form className="g-form" onSubmit={(e) => {
        e.preventDefault()
        buka({ j: 'buatPin', kelas, anak: { nickname: nama.trim(), parentWhatsapp: wa.trim() || undefined, photoUrl: foto ?? undefined } })
      }}>
        <label>Nama Panggilan<input value={nama} onChange={(e) => setNama(e.target.value)} maxLength={50} required /></label>
        <label>Nomor WhatsApp Orang Tua<input type="tel" inputMode="tel" value={wa} onChange={(e) => setWa(e.target.value)} placeholder="08…" /></label>
        <span className="g-label">Foto</span>
        <label className="g-unggah">
          {foto ? <img src={foto} alt="Foto anak" /> : <IkonGambar />}
          <input type="file" accept="image/*" onChange={(e) => void pilihFoto(e.target.files?.[0])} />
          <span className="sr">Pilih foto anak</span>
        </label>
        <div className="m-bawah">
          <Tombol type="submit" disabled={!nama.trim()}>Tambah Anak</Tombol>
        </div>
      </form>
    </Header>
  )
}

const IkonGambar = () => (
  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#d9a72b" strokeWidth="1.8" aria-hidden="true">
    <rect x="3" y="4" width="18" height="16" rx="3" /><circle cx="9" cy="10" r="2" /><path d="m4 18 5-5 4 4 3-3 4 4" />
  </svg>
)

/** Tiga kotak PIN + 9 gambar. Ketuk gambar untuk mengisi, ketuk kotak untuk menghapus. */
function PilihPin({ judul, onKembali, sibuk, onSimpan }: { judul: string; onKembali: () => void; sibuk: boolean; onSimpan: (pin: number[]) => void }) {
  const [pin, setPin] = useState<number[]>([])
  return (
    <Header judul={judul} onKembali={onKembali}>
      <div className="g-pin-slot">
        {[0, 1, 2].map((i) => (
          <button key={i} type="button" className={pin[i] ? 'isi' : ''} onClick={() => setPin(pin.filter((_, k) => k !== i))} aria-label={pin[i] ? `Hapus gambar ${i + 1}` : `Kotak ${i + 1} kosong`}>
            {pin[i] && <img src={PIN_IMAGES[pin[i]]} alt="" />}
          </button>
        ))}
      </div>
      <div className="g-pin-grid">
        {PIN_NUMBERS.map((n) => (
          <button key={n} type="button" onClick={() => pin.length < 3 && setPin([...pin, n])} disabled={pin.length >= 3} aria-label={`Gambar ${n}`}>
            <img src={PIN_IMAGES[n]} alt="" />
          </button>
        ))}
      </div>
      <div className="m-bawah">
        <Tombol onClick={() => onSimpan(pin)} disabled={pin.length < 3 || sibuk}>{sibuk ? 'Menyimpan…' : 'Simpan'}</Tombol>
      </div>
    </Header>
  )
}

function BuatPinAnakBaru({ apiG, gagal, kembali, ganti, kelas, anak }: Umum & { kelas: Kelas; anak: AnakBaru }) {
  const [sibuk, setSibuk] = useState(false)
  async function simpan(pin: number[]) {
    setSibuk(true)
    try {
      const r = await apiG<{ id: string; invite: { inviteUrl: string } }>('/students', { body: { ...anak, picturePassword: pin, classroomId: kelas.id } })
      simpanPin(r.id, pin)
      ganti({ j: 'ditambahkan', nama: anak.nickname, link: r.invite.inviteUrl, wa: anak.parentWhatsapp ?? null }, 2) // buang Buat Pin + formulir Tambah Anak
    } catch (e) { gagal(e) } finally { setSibuk(false) }
  }
  return <PilihPin judul="Buat Pin" onKembali={kembali} sibuk={sibuk} onSimpan={(p) => void simpan(p)} />
}

function Ditambahkan({ kembali, toast, nama, link, wa }: Umum & { nama: string; link: string; wa: string | null }) {
  const pesan = `Halo, silakan aktifkan akun RupaKata untuk mendampingi ${nama} berlatih bicara di rumah: ${link}`
  async function salin() {
    try {
      await navigator.clipboard.writeText(link)
      toast({ judul: 'Link Disalin', pesan: 'Tempel dan kirim ke orang tua.' })
    } catch {
      toast({ judul: 'Gagal Menyalin', pesan: 'Tekan lama link di atas untuk menyalin.' })
    }
  }
  // Nomor 08… disimpan backend sebagai 628…; untuk wa.me cukup ganti 0 di depan.
  const nomor = wa?.replace(/\D/g, '').replace(/^0/, '62')
  return (
    <Header judul="Anak Ditambahkan" onKembali={kembali}>
      <Kartu>
        <b>Link Undangan Orang Tua</b>
        <p className="m-teks gelap g-link">{link}</p>
        <p className="m-teks kecil">Berlaku 7 hari, sekali pakai.</p>
      </Kartu>
      <Tombol onClick={() => void salin()}>Salin Link</Tombol>
      {nomor && <a className="m-tombol sekunder g-tautan" href={`https://wa.me/${nomor}?text=${encodeURIComponent(pesan)}`} target="_blank" rel="noreferrer">Kirim lewat WhatsApp</a>}
    </Header>
  )
}

// ------------------------------------------------------------------ Detail anak, Report, Kendali Manual

interface Detail {
  student: { id: string; nickname: string; isLocked: boolean; parentWhatsapp: string | null }
  status: Record<string, Status>
  canDo: string[]
  totalPoints: number
  practiceDays7: number
  streak: { current: number }
  tanggalLahir: string | null
  mulaiAlatDengar: string | null
  usiaMendengar: { tahun: number; dasar: 'alat_dengar' | 'lahir' } | null
  bunyiTertinggal: string[]
  kualitasData: { persenLayak: number; dicatat: number } | null
}

function useDetail(apiG: ApiGuru, id: string, gagal: (e: unknown) => void) {
  return useMuat(useCallback(() => apiG<Detail>(`/dashboard/students/${id}`), [apiG, id]), gagal)
}

function DetailAnak({ apiG, gagal, buka, kembali, id }: Umum & { id: string }) {
  const [d] = useDetail(apiG, id, gagal)
  const pin = pinTersimpan(id)
  if (!d) return <Header judul="Memuat…" onKembali={kembali}><p className="m-teks">Memuat…</p></Header>
  return (
    <Header judul={d.student.nickname} onKembali={kembali}>
      <Kartu>
        <b>Pin Anak</b>
        {pin ? (
          <div className="g-pin-lihat">{pin.map((n, i) => <img key={i} src={PIN_IMAGES[n]} alt={`Gambar ${n}`} />)}</div>
        ) : (
          <p className="m-teks">PIN tersimpan aman dan tidak bisa dilihat. Kalau anak lupa, buat PIN baru lewat Kendali Manual.</p>
        )}
        {d.student.isLocked && <p className="m-teks merah">Profil terkunci karena salah PIN.</p>}
      </Kartu>
      <div className="m-bawah">
        <Tombol onClick={() => buka({ j: 'report', id })}>Report Perkembangan</Tombol>
        <Tombol sekunder onClick={() => buka({ j: 'kendali', id })}>Kendali Manual</Tombol>
      </div>
    </Header>
  )
}

const NILAI_BAR: Record<Status, number> = { sudah_bisa: 100, hampir_bisa: 66, sedang_dilatih: 33, belum_dilatih: 0 }

function Report({ apiG, gagal, kembali, toast, id }: Umum & { id: string }) {
  const [d, ulang] = useDetail(apiG, id, gagal)
  const [grafik] = useMuat(useCallback(() => apiG<Grafik>(`/dashboard/students/${id}/chart?days=7`), [apiG, id]), gagal)
  const [lahir, setLahir] = useState<string | null>(null)
  const [alat, setAlat] = useState<string | null>(null)
  const [unduh, setUnduh] = useState(false)

  if (!d) return <Header judul="Memuat…" onKembali={kembali}><p className="m-teks">Memuat…</p></Header>

  async function simpanTanggal() {
    try {
      await apiG(`/students/${id}`, { method: 'PATCH', body: { birthDate: (lahir ?? d!.tanggalLahir) || null, hearingAidSince: (alat ?? d!.mulaiAlatDengar) || null } })
      toast({ judul: 'Tersimpan', pesan: 'Data usia anak diperbarui.' })
      setLahir(null); setAlat(null); ulang()
    } catch (e) { gagal(e) }
  }
  async function pdf() {
    setUnduh(true)
    try {
      location.href = (await apiG<{ url: string }>(`/dashboard/class/report-link?studentId=${id}`)).url
    } catch (e) { gagal(e) } finally { setUnduh(false) }
  }
  function kirimOrtu() {
    const bisa = d!.canDo.length ? d!.canDo.join(', ') : 'belum ada bunyi yang dikuasai'
    const prioritas = d!.bunyiTertinggal.length ? ` Mohon bantu latih di rumah: ${d!.bunyiTertinggal.map(namaBunyi).join(', ')}.` : ''
    const teks = `Laporan RupaKata untuk ${d!.student.nickname}: ${d!.practiceDays7} hari latihan minggu ini, ${d!.totalPoints} poin, streak ${d!.streak.current} hari. Sudah bisa: ${bisa}.${prioritas}`
    const nomor = d!.student.parentWhatsapp
    if (nomor) window.open(`https://wa.me/${nomor}?text=${encodeURIComponent(teks)}`, '_blank', 'noreferrer')
    else navigator.clipboard.writeText(teks).then(
      () => toast({ judul: 'Laporan Disalin', pesan: 'Nomor WhatsApp orang tua belum diisi. Tempel laporan ini ke pesan.' }),
      () => toast({ judul: 'Nomor Belum Ada', pesan: 'Nomor WhatsApp orang tua belum diisi.' }),
    )
  }

  const tahap = d.usiaMendengar
    ? `${d.usiaMendengar.tahun} tahun (${d.usiaMendengar.dasar === 'alat_dengar' ? 'sejak alat bantu dengar' : 'dari tanggal lahir'})`
    : 'belum diisi'

  return (
    <Header judul={`Report ${d.student.nickname}`} onKembali={kembali}>
      <div className="m-tiga">
        <Kartu className="tengah"><span className="m-angka">{d.practiceDays7}/7</span><span className="m-teks kecil">Hari latihan</span></Kartu>
        <Kartu className="tengah"><span className="m-angka">⭐ {d.totalPoints}</span><span className="m-teks kecil">Poin</span></Kartu>
        <Kartu className="tengah"><span className="m-angka">🔥 {d.streak.current}</span><span className="m-teks kecil">Streak</span></Kartu>
      </div>
      <Kartu>
        <b>Perkembangan Bicara (%)</b>
        {grafik ? <GrafikAkurasi g={grafik} /> : <p className="m-teks">Memuat grafik…</p>}
      </Kartu>
      <Kartu>
        <b>Penguasaan Bunyi</b>
        {Object.entries(d.status).map(([bunyi, st]) => (
          <div key={bunyi} className="g-bunyi">
            <div className="m-baris"><span>{st === 'sudah_bisa' ? '✓ ' : ''}{namaBunyi(bunyi)}</span><span className="m-teks kecil">{ARTI[st]}</span></div>
            <Bar nilai={NILAI_BAR[st]} />
          </div>
        ))}
      </Kartu>
      <Kartu>
        <b>Usia mendengar: {tahap}</b>
        <p className="m-teks">
          {!d.usiaMendengar ? 'Isi tanggal di bawah supaya perkembangan bisa dibandingkan dengan tahap usianya.'
            : d.bunyiTertinggal.length ? `Sesuai tahap usia, prioritaskan: ${d.bunyiTertinggal.map(namaBunyi).join(', ')}.`
            : 'Semua bunyi sesuai tahap usianya sudah dikuasai.'}
        </p>
        {d.kualitasData && <p className="m-teks">Kondisi latihan layak: {d.kualitasData.persenLayak}% dari {d.kualitasData.dicatat} latihan (cahaya, jarak, bising).</p>}
        <label className="g-tanggal">Tanggal lahir<input type="date" value={lahir ?? d.tanggalLahir ?? ''} onChange={(e) => setLahir(e.target.value)} /></label>
        <label className="g-tanggal">Mulai pakai alat bantu dengar / implan<input type="date" value={alat ?? d.mulaiAlatDengar ?? ''} onChange={(e) => setAlat(e.target.value)} /></label>
        {(lahir !== null || alat !== null) && <Tombol onClick={() => void simpanTanggal()}>Simpan Tanggal</Tombol>}
        <p className="m-teks kecil">Tahap usia = acuan awal dari studi pemerolehan bunyi anak, bukan diagnosis.</p>
      </Kartu>
      <div className="m-bawah">
        <Tombol onClick={kirimOrtu}>Kirim ke Orang Tua</Tombol>
        <Tombol sekunder onClick={() => void pdf()} disabled={unduh}>{unduh ? 'Menyiapkan…' : 'Unduh PDF'}</Tombol>
      </div>
    </Header>
  )
}

const IkonReset = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
    <path d="M4 12a8 8 0 1 0 2.4-5.7" /><path d="M4 4v4h4" />
  </svg>
)
const IkonGembok = ({ size = 22 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
    <rect x="5" y="10" width="14" height="10" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" />
  </svg>
)

function Kendali({ apiG, gagal, buka, kembali, id }: Umum & { id: string }) {
  const [d] = useDetail(apiG, id, gagal)
  return (
    <Header judul="Kendali Manual" onKembali={kembali}>
      <Baris judul="Reset Pin" ikon={<IkonReset />} onClick={() => d && buka({ j: 'resetPin', id, nama: d.student.nickname })} />
      <Baris judul="Buka Profile Terkunci" ikon={<IkonGembok />} onClick={() => buka({ j: 'terkunci' })} />
    </Header>
  )
}

function ResetPin({ apiG, gagal, kembali, toast, id, nama }: Umum & { id: string; nama: string }) {
  const [sibuk, setSibuk] = useState(false)
  async function simpan(pin: number[]) {
    setSibuk(true)
    try {
      await apiG(`/students/${id}/picture-password`, { method: 'PUT', body: { picturePassword: pin } })
      simpanPin(id, pin)
      toast({ judul: 'PIN Diganti', pesan: `PIN baru ${nama} sudah aktif. Profilnya juga terbuka.` })
      kembali()
    } catch (e) { gagal(e) } finally { setSibuk(false) }
  }
  return <PilihPin judul="Buat Pin Baru" onKembali={kembali} sibuk={sibuk} onSimpan={(p) => void simpan(p)} />
}

/** Semua profil terkunci (salah PIN) di semua kelas guru. */
function Terkunci({ apiG, gagal, kembali, toast }: Umum) {
  const [daftar, ulang] = useMuat(useCallback(async () => {
    const kelas = await apiG<Kelas[]>('/classrooms')
    const isi = await Promise.all(kelas.map((k) => apiG<{ students: Ringkas[] }>(`/dashboard/class?classroomId=${k.id}`)
      .then((r) => r.students.filter((s) => s.isLocked).map((s) => ({ ...s, kelas: k.name })))))
    return isi.flat()
  }, [apiG]), gagal)
  const [pilih, setPilih] = useState<(Ringkas & { kelas: string }) | null>(null)

  async function bukaKunci() {
    if (!pilih) return
    try {
      await apiG(`/students/${pilih.id}/unlock`, { method: 'POST' })
      toast({ judul: 'Profil Dibuka', pesan: `${pilih.nickname} bisa masuk lagi.` })
      setPilih(null)
      ulang()
    } catch (e) { gagal(e) }
  }

  return (
    <Header judul="Profile Terkunci" onKembali={kembali}>
      {!daftar ? <p className="m-teks">Memuat…</p> : !daftar.length ? (
        <Kartu><p className="m-teks">Tidak ada profil yang terkunci.</p></Kartu>
      ) : daftar.map((a) => <Baris key={a.id} judul={a.nickname} sub={`${a.kelas} · salah PIN 3 kali`} onClick={() => setPilih(a)} />)}
      {pilih && (
        <Popup>
          <button className="g-tutup" onClick={() => setPilih(null)} aria-label="Tutup">✕</button>
          <span className="g-gembok"><IkonGembok size={64} /></span>
          <b className="m-popup-judul">{pilih.nickname}</b>
          <Tombol onClick={() => void bukaKunci()}>Buka Kunci</Tombol>
        </Popup>
      )}
    </Header>
  )
}
