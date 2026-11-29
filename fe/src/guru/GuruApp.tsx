import { useCallback, useEffect, useMemo, useState } from 'react'
import '@fontsource/poppins/400.css'
import '@fontsource/poppins/600.css'
import '@fontsource/poppins/700.css'
import { api, ApiError, buatCache } from '../api'
import navAkun from '../assets/ortu/nav-akun.png'
import navBeranda from '../assets/ortu/nav-beranda.png'
import navLaporan from '../assets/ortu/nav-laporan.png'
import navProgress from '../assets/ortu/nav-progress.png'
import { Akun } from '../ortu/Progres'
import { Header, KepalaKuning, Kartu, KotakCentang, Toast, Tombol, type DataToast } from '../ortu/ui'
import { TabAnak, type LayarAnak } from './Anak'
import { Pantau } from './Pantau'
import { useMuat, type ApiGuru, type Kelas, type SesiGuru, type Status } from './data'

/** Aplikasi guru di web (/guru), tampilan sama dengan aplikasi orang tua. Menggantikan app Android guru. */


const KUNCI = 'satu.guru'
/** Cache GET guru (30 detik); setiap simpan/kirim mengosongkannya. */
const cacheGuru = buatCache()
function muatSesi(): SesiGuru | null {
  try { return JSON.parse(localStorage.getItem(KUNCI) ?? 'null') } catch { return null }
}
function simpanSesi(s: SesiGuru | null) {
  try { if (s) localStorage.setItem(KUNCI, JSON.stringify(s)); else localStorage.removeItem(KUNCI) } catch { /* diblokir */ }
}

export function GuruApp() {
  const [sesi, setSesi] = useState<SesiGuru | null>(muatSesi)
  useEffect(() => { document.title = 'RupaKata untuk Guru' }, [])
  const keluar = useCallback(() => { cacheGuru.kosongkan(); simpanSesi(null); setSesi(null) }, [])
  const masuk = (s: SesiGuru) => { simpanSesi(s); setSesi(s) }
  return <div className="m-app">{sesi ? <Utama sesi={sesi} keluar={keluar} /> : <Masuk onMasuk={masuk} />}</div>
}

// ------------------------------------------------------------------ Masuk

function Masuk({ onMasuk }: { onMasuk: (s: SesiGuru) => void }) {
  const [email, setEmail] = useState('')
  const [sandi, setSandi] = useState('')
  const [sibuk, setSibuk] = useState(false)
  const [toast, setToast] = useState<DataToast>(null)

  async function kirim(e: React.FormEvent) {
    e.preventDefault()
    setSibuk(true)
    try {
      const r = await api<{ token: string; teacher: { name: string; email: string }; classrooms: Kelas[] }>(
        '/auth/teacher/login', { body: { email: email.trim(), password: sandi } },
      )
      onMasuk({ token: r.token, nama: r.teacher.name, email: r.teacher.email, kelas: r.classrooms.map(({ id, name }) => ({ id, name })) })
    } catch (err) {
      const s = err instanceof ApiError ? err.status : 0
      setToast({ judul: 'Gagal Masuk', pesan: s === 401 ? 'Email atau kata sandi salah.' : s === 429 ? 'Terlalu banyak percobaan. Tunggu 15 menit.' : (err as Error).message })
    } finally {
      setSibuk(false)
    }
  }

  return (
    <>
      <div className="l-layar">
        <KepalaKuning />
        <form className="l-form" onSubmit={kirim}>
          <h1>Masuk</h1>
          <label>Email<input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
          <label>Kata Sandi<input type="password" autoComplete="current-password" value={sandi} onChange={(e) => setSandi(e.target.value)} required /></label>
          <button type="submit" className="l-masuk" disabled={sibuk}>{sibuk ? 'Memproses...' : 'Masuk'}</button>
          <button type="button" className="l-lupa" onClick={() => setToast({ judul: 'Lupa Kata Sandi', pesan: 'Hubungi admin sekolah untuk mengatur ulang kata sandi.' })}>
            Lupa Kata Sandi?
          </button>
        </form>
      </div>
      <Toast data={toast} onTutup={() => setToast(null)} />
    </>
  )
}

// ------------------------------------------------------------------ kerangka + navigasi

type Tab = 'peta' | 'tugas' | 'anak' | 'akun'
const TABS: { id: Tab; nama: string; ikon: string }[] = [
  { id: 'peta', nama: 'Peta', ikon: navBeranda },
  { id: 'tugas', nama: 'Tugas', ikon: navProgress },
  { id: 'anak', nama: 'Anak', ikon: navLaporan },
  { id: 'akun', nama: 'Akun', ikon: navAkun },
]

function Utama({ sesi, keluar }: { sesi: SesiGuru; keluar: () => void }) {
  const apiG: ApiGuru = useMemo(() => async (path, opts = {}) => {
    try {
      return await cacheGuru.lewat(path, opts, () => api(path, { ...opts, token: sesi.token }))
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) keluar()
      throw e
    }
  }, [sesi, keluar])
  const [tab, setTab] = useState<Tab>('peta')
  const [kelas, setKelas] = useState(sesi.kelas[0] ?? null)
  // Tab Anak punya tumpukan layar sendiri (Kelas Saya -> Kelas -> Anak -> ...); tombol kembali = pop.
  const [tumpuk, setTumpuk] = useState<LayarAnak[]>([{ j: 'kelasSaya' }])
  const [toast, setToast] = useState<DataToast>(null)
  const gagal = useCallback((e: unknown) => setToast({ judul: 'Gagal', pesan: (e as Error).message }), [])

  const bukaAnak = (id: string) => { setTumpuk([{ j: 'kelasSaya' }, { j: 'anak', id }]); setTab('anak') }
  const q = kelas ? `?classroomId=${kelas.id}` : ''
  const navAnak = {
    buka: (l: LayarAnak) => { setTumpuk((t) => [...t, l]); scrollTo(0, 0) },
    kembali: () => setTumpuk((t) => (t.length > 1 ? t.slice(0, -1) : t)),
    // ganti `buang` layar teratas dengan `l`
    ganti: (l: LayarAnak, buang = 1) => setTumpuk((t) => [...t.slice(0, -buang), l]),
  }

  let isi
  if (tab === 'peta') isi = <Peta apiG={apiG} q={q} sesi={sesi} kelas={kelas} onKelas={setKelas} onAnak={bukaAnak} gagal={gagal} />
  else if (tab === 'tugas') isi = <TugasHarian apiG={apiG} q={q} gagal={gagal} onToast={setToast} />
  else if (tab === 'anak') isi = <TabAnak layar={tumpuk[tumpuk.length - 1]!} apiG={apiG} gagal={gagal} toast={setToast} {...navAnak} />
  else isi = <Akun sesi={sesi} onKeluar={keluar} />

  return (
    <>
      {isi}
      <nav className="m-nav g-nav">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => { setTab(t.id); if (t.id === 'anak' && tab === 'anak') setTumpuk([{ j: 'kelasSaya' }]) }}>
            <i className="m-nav-garis" />
            <img src={t.ikon} alt="" />
            <span>{t.nama}</span>
          </button>
        ))}
      </nav>
      <Toast data={toast} onTutup={() => setToast(null)} />
    </>
  )
}

// ------------------------------------------------------------------ Peta kelas (grafik pantauan + tabel bunyi per level di Pantau.tsx)

interface BarisAnak { id: string; nickname: string; status: Record<string, Status> }
interface TabelKelas { classroom: Kelas; sounds: string[]; students: BarisAnak[] }

function Peta({ apiG, q, sesi, kelas, onKelas, onAnak, gagal }: {
  apiG: ApiGuru; q: string; sesi: SesiGuru; kelas: Kelas | null; onKelas: (k: Kelas) => void; onAnak: (id: string) => void; gagal: (e: unknown) => void
}) {
  const [sibuk, setSibuk] = useState(false)

  async function unduh() {
    setSibuk(true)
    try {
      const { url } = await apiG<{ url: string }>(`/dashboard/class/report-link${q}`)
      location.href = url
    } catch (e) { gagal(e) } finally { setSibuk(false) }
  }

  return (
    <Header judul={kelas?.name ?? 'Kelas'}>
      {sesi.kelas.length > 1 && (
        <div className="m-pilih-anak">
          {sesi.kelas.map((k) => <button key={k.id} className={k.id === kelas?.id ? 'on' : ''} onClick={() => onKelas(k)}>{k.name}</button>)}
        </div>
      )}
      <Pantau apiG={apiG} q={q} gagal={gagal} onAnak={onAnak} />
      <div className="m-bawah">
        <Tombol sekunder onClick={() => void unduh()} disabled={sibuk}>{sibuk ? 'Menyiapkan…' : 'Unduh Laporan PDF Kelas'}</Tombol>
      </div>
    </Header>
  )
}

// ------------------------------------------------------------------ Tugas Harian (usulan AI -> setujui)

interface TugasAktif { studentId: string; items: { item: string }[] }
interface Usulan { student: { id: string; nickname: string }; items: { levelId: string; item: string; text: string; reason?: string }[] }

function TugasHarian({ apiG, q, gagal, onToast }: { apiG: ApiGuru; q: string; gagal: (e: unknown) => void; onToast: (t: DataToast) => void }) {
  const [usulan, ulang] = useMuat(useCallback(() => apiG<Usulan[]>(`/ai/class/suggested-homework${q}`), [apiG, q]), gagal)
  const [pilih, setPilih] = useState<Set<string> | null>(null)
  const [tambah, setTambah] = useState(false)
  const [sibuk, setSibuk] = useState(false)

  const ada = (usulan ?? []).filter((u) => u.items.length)
  // Usulan yang latihannya sudah ada di tugas aktif anak = sudah terkirim, supaya tidak terkirim ganda.
  const [aktif, ulangAktif] = useMuat(useCallback(
    () => apiG<TugasAktif[]>(`/homework/submissions${q ? `${q}&` : '?'}status=assigned`), [apiG, q]), gagal)
  const terkirim = (u: Usulan) => u.items.every((i) => aktif?.some((t) => t.studentId === u.student.id && t.items.some((x) => x.item === i.item)))
  const baru = aktif ? ada.filter((u) => !terkirim(u)) : []
  const terpilih = new Set(baru.map((u) => u.student.id).filter((id) => pilih?.has(id) ?? true)) // awalnya semua dicentang
  const ubah = (id: string) => {
    const berikut = new Set(terpilih)
    if (berikut.has(id)) berikut.delete(id); else berikut.add(id)
    setPilih(berikut)
  }

  async function setujui() {
    const assignments = baru.filter((u) => terpilih.has(u.student.id))
      .map((u) => ({ studentId: u.student.id, items: u.items.map(({ levelId, item }) => ({ levelId, item })) }))
    if (!assignments.length) return
    setSibuk(true)
    try {
      await apiG('/homework/batch', { body: { assignments } })
      onToast({ judul: 'Tugas Terkirim', pesan: `Tugas dikirim ke ${assignments.length} anak.` })
      setPilih(new Set()) // sisa yang tidak dicentang tidak otomatis tercentang lagi
      ulang()
      ulangAktif()
    } catch (e) { gagal(e) } finally { setSibuk(false) }
  }

  if (tambah) return <TambahTugas apiG={apiG} q={q} gagal={gagal} onSelesai={(pesan) => { setTambah(false); if (pesan) onToast(pesan) }} />

  return (
    <Header judul="Tugas Harian">
      {!usulan || !aktif ? <p className="m-teks">Menyiapkan usulan tugas…</p> : !ada.length ? (
        <Kartu><p className="m-teks">Belum ada usulan tugas hari ini.</p></Kartu>
      ) : ada.map((u) => {
        const sudah = terkirim(u)
        return (
          <Kartu key={u.student.id} onClick={sudah ? undefined : () => ubah(u.student.id)} className="g-tugas">
            <div className="m-baris kiri">
              <span className="g-centang"><KotakCentang selesai={sudah || terpilih.has(u.student.id)} /></span>
              <div>
                <b className="m-teks-besar">{u.student.nickname}</b>
                <p className="m-teks gelap">{u.items.map((i) => i.text).join(' - ')}</p>
                {sudah && <p className="m-teks kecil">Sudah terkirim, menunggu dikerjakan</p>}
              </div>
            </div>
          </Kartu>
        )
      })}
      <div className="m-bawah">
        <Tombol onClick={() => void setujui()} disabled={sibuk || !terpilih.size}>
          {sibuk ? 'Mengirim…' : aktif && ada.length && !baru.length ? 'Semua Sudah Terkirim' : terpilih.size === baru.length ? 'Setujui Semua' : `Setujui ${terpilih.size} Tugas`}
        </Tombol>
        <Tombol sekunder onClick={() => setTambah(true)}>Tambah Tugas</Tombol>
      </div>
    </Header>
  )
}

function TambahTugas({ apiG, q, gagal, onSelesai }: { apiG: ApiGuru; q: string; gagal: (e: unknown) => void; onSelesai: (t?: DataToast) => void }) {
  const [tabel] = useMuat(useCallback(() => apiG<TabelKelas>(`/dashboard/class/sounds${q}`), [apiG, q]), gagal)
  const [anak, setAnak] = useState<Set<string>>(new Set())
  const [kata, setKata] = useState('')
  const [daftar, setDaftar] = useState<string[]>([])
  const [sibuk, setSibuk] = useState(false)
  const semua = tabel?.students ?? []

  const ubahAnak = (id: string) => {
    const baru = new Set(anak)
    if (baru.has(id)) baru.delete(id); else baru.add(id)
    setAnak(baru)
  }
  const masukkan = () => {
    // "bola, apel ayam" -> tiga kata sekaligus
    const baru = kata.toLowerCase().split(/[\s,]+/).filter((k) => k && !daftar.includes(k))
    setDaftar([...daftar, ...baru].slice(0, 10))
    setKata('')
  }
  async function kirim() {
    const kataAkhir = [...daftar, ...kata.toLowerCase().split(/[\s,]+/).filter(Boolean)].slice(0, 10)
    if (!anak.size || !kataAkhir.length) return
    setSibuk(true)
    try {
      // Backend mencocokkan teks latihan ("bola", "f") ke id latihan di kurikulum; semua atau tidak sama sekali.
      await apiG('/homework/batch', { body: { assignments: [...anak].map((studentId) => ({ studentId, items: kataAkhir.map((item) => ({ item })) })) } })
      onSelesai({ judul: 'Tugas Terkirim', pesan: `Tugas dikirim ke ${anak.size} anak.` })
    } catch (e) { gagal(e) } finally { setSibuk(false) }
  }

  return (
    <Header judul="Tambah Tugas" onKembali={() => onSelesai()}>
      <form className="g-form" onSubmit={(e) => { e.preventDefault(); masukkan() }}>
        <span className="g-label">Untuk anak</span>
        <div className="m-pilih-anak kiri">
          <button type="button" className={anak.size === semua.length && semua.length ? 'on' : ''} onClick={() => setAnak(new Set(anak.size === semua.length ? [] : semua.map((a) => a.id)))}>Semua</button>
          {semua.map((a) => <button type="button" key={a.id} className={anak.has(a.id) ? 'on' : ''} onClick={() => ubahAnak(a.id)} aria-pressed={anak.has(a.id)}>{a.nickname}</button>)}
        </div>
        <label>Kata
          <span className="g-tambah">
            <input value={kata} onChange={(e) => setKata(e.target.value)} placeholder="Contoh: f, bola, apel" maxLength={100} />
            <button type="submit">+ Kata</button>
          </span>
        </label>
        {daftar.length > 0 && (
          <div className="g-kata">
            {daftar.map((d) => <button type="button" key={d} onClick={() => setDaftar(daftar.filter((x) => x !== d))} aria-label={`Hapus ${d}`}>{d} ✕</button>)}
          </div>
        )}
        <p className="m-teks kecil">Ketik bunyi atau kata dari kurikulum (a, m, f, ma, bola, …). Kata yang tidak ada di kurikulum akan ditolak.</p>
      </form>
      <div className="m-bawah">
        <Tombol onClick={() => void kirim()} disabled={sibuk || !anak.size || (!daftar.length && !kata.trim())}>{sibuk ? 'Mengirim…' : 'Tambah Tugas'}</Tombol>
      </div>
    </Header>
  )
}
