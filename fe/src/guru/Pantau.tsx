/**
 * Pantau Kelas: semua grafik anak dalam satu layar, supaya guru tidak perlu membuka anak satu per satu.
 * Data: GET /dashboard/class/analytics (satu panggilan).
 */
import { useCallback, useMemo, useState } from 'react'
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart,
  RadialBar, RadialBarChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { Gradasi, KotakInfo, SUMBU, WARNA } from '../grafik'
import { Kartu } from '../ortu/ui'
import { LABEL, namaBunyi, useMuat, type ApiGuru, type Status } from './data'

interface AnakPantau {
  id: string
  nickname: string
  attempts: number
  correct: number
  accuracy: number
  minutes: number
  practiceDays: number
  progresPeta: number
  bunyi: Record<string, number>
  statusBunyi?: Record<string, Status>
  petaItem?: Record<string, { stars: number; attempts: number }>
  tebak?: { jawab: number; benar: number; akurasi: number }
  levelSekarang: { title: string; hari: number; jam?: number; status: 'tuntas' | 'berjalan' } | null
  levels: { levelId: string; title: string; status: 'tuntas' | 'berjalan'; hari: number; attempts: number; minutes: number }[]
  perhatian: string[]
}
interface DataPantau {
  days: number
  summary: { students: number; activeToday: number; attempts: number; minutes: number; accuracy: number; needAttention: number }
  daily: { date: string; label: string; attempts: number; correct: number; accuracy: number; active: number }[]
  students: AnakPantau[]
  levels: { levelId: string; title: string; tuntas: number; berjalan: number; rataJamTuntas?: number | null; rataHariTuntas: number | null }[]
  sounds: { bunyi: string; rata: number }[]
  peta?: { nama: string; items: { id: string; text: string }[] }[]
  tertukar?: { item: string; chosen: string; jumlah: number }[]
}

const RENTANG = [7, 14, 30]
const pendek = (s: string) => LABEL[s]?.[0] ?? s
/** Jam di level; backend lama hanya mengirim hari. */
const jamDari = (l: { jam?: number; hari: number }) => l.jam ?? l.hari * 24
/** 10 -> "10 jam", 77 -> "3 hari". */
const durasi = (jam: number) => (Math.round(jam) < 24 ? `${Math.max(1, Math.round(jam))} jam` : `${Math.floor(jam / 24)} hari`)

export function Pantau({ apiG, q, gagal, onAnak }: { apiG: ApiGuru; q: string; gagal: (e: unknown) => void; onAnak: (id: string) => void }) {
  const [hari, setHari] = useState(14)
  const sambung = q ? `${q}&days=${hari}` : `?days=${hari}`
  const [d] = useMuat(useCallback(() => apiG<DataPantau>(`/dashboard/class/analytics${sambung}`), [apiG, sambung]), gagal)

  return (
    <section className="g-pantau" aria-label="Pantau kelas">
      <div className="g-saring" role="group" aria-label="Rentang waktu">
        {RENTANG.map((r) => <button key={r} className={r === hari ? 'on' : ''} aria-pressed={r === hari} onClick={() => setHari(r)}>{r} hari</button>)}
      </div>
      {!d ? <p className="m-teks">Memuat grafik kelas…</p> : !d.students.length ? <Kartu><p className="m-teks">Belum ada anak di kelas ini.</p></Kartu> : (
        <>
          <Ringkasan d={d} />
          <Perhatian d={d} onAnak={onAnak} />
          <div className="g-dasbor">
            <TrenKelas d={d} />
            <LatihanPerAnak d={d} onAnak={onAnak} />
            <ProgresPeta d={d} onAnak={onAnak} />
            <PenguasaanBunyi d={d} />
            <TabelBunyiLevel d={d} onAnak={onAnak} />
            <MembacaBibir d={d} onAnak={onAnak} />
            <LamaLevel d={d} onAnak={onAnak} />
          </div>
        </>
      )}
    </section>
  )
}

// ------------------------------------------------------------------ angka ringkas + anak yang perlu perhatian

function Ringkasan({ d }: { d: DataPantau }) {
  const s = d.summary
  const kotak: [string, string][] = [
    [`${s.activeToday}/${s.students}`, 'Latihan hari ini'],
    [`${s.accuracy}%`, `Akurasi ${d.days} hari`],
    [`${s.attempts}`, 'Total latihan'],
    [`${s.minutes}`, 'Menit latihan'],
  ]
  return (
    <div className="g-angka">
      {kotak.map(([n, l]) => <Kartu key={l} className="tengah"><span className="m-angka">{n}</span><span className="m-teks kecil">{l}</span></Kartu>)}
    </div>
  )
}

function Perhatian({ d, onAnak }: { d: DataPantau; onAnak: (id: string) => void }) {
  const daftar = d.students.filter((s) => s.perhatian.length)
  if (!daftar.length) return <Kartu><b>Semua anak berjalan baik</b><p className="m-teks">Tidak ada yang macet di level atau lama tidak latihan.</p></Kartu>
  return (
    <Kartu className="g-perhatian">
      <b>Perlu perhatian ({daftar.length})</b>
      <ul>
        {daftar.map((s) => (
          <li key={s.id}>
            <button onClick={() => onAnak(s.id)}><strong>{s.nickname}</strong> <span>{s.perhatian.join(' · ')}</span></button>
          </li>
        ))}
      </ul>
    </Kartu>
  )
}

function KartuGrafik({ judul, sub, children, lebar }: { judul: string; sub?: string; children: React.ReactNode; lebar?: boolean }) {
  return (
    <Kartu className={`g-grafik ${lebar ? 'lebar' : ''}`}>
      <b>{judul}</b>
      {sub && <span className="m-teks kecil">{sub}</span>}
      {children}
    </Kartu>
  )
}

// ------------------------------------------------------------------ 1. tren kelas (area)

function TrenKelas({ d }: { d: DataPantau }) {
  const data = d.daily.map((h) => ({
    ...h,
    hari: d.days > 14 ? h.label.split(' ')[1] : h.label.split(' ')[0],
    akurasi: h.attempts ? h.accuracy : null,
    aktif: d.summary.students ? Math.round((h.active * 100) / d.summary.students) : 0,
  }))
  return (
    <KartuGrafik judul="Tren Kelas" sub="Akurasi rata-rata dan persen anak yang latihan per hari" lebar>
      <div className="g-tinggi">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 10, right: 8, left: -14, bottom: 0 }}>
            <defs>
              <Gradasi id="g-akurasi" warna={WARNA.utama} />
              <Gradasi id="g-aktif" warna={WARNA.biru} />
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke={WARNA.garis} />
            <XAxis dataKey="hari" tickLine={false} axisLine={false} tick={SUMBU} interval="preserveStartEnd" minTickGap={8} />
            <YAxis domain={[0, 100]} ticks={[0, 50, 100]} tickFormatter={(v) => `${v}%`} tickLine={false} axisLine={false} tick={SUMBU} />
            <Tooltip
              cursor={{ stroke: '#d8c79a' }}
              content={({ active, payload }) => {
                const h = payload?.[0]?.payload as (typeof data)[number] | undefined
                if (!active || !h) return null
                return <KotakInfo judul={h.label} baris={[
                  ['Akurasi', h.attempts ? `${h.accuracy}%` : '-', WARNA.utama],
                  ['Anak latihan', `${h.active} (${h.aktif}%)`, WARNA.biru],
                  ['Latihan', h.attempts],
                ]} />
              }}
            />
            <Legend iconType="circle" iconSize={9} wrapperStyle={{ fontSize: 12, color: WARNA.teks }} />
            <Area name="Anak yang latihan" type="monotone" dataKey="aktif" stroke={WARNA.biru} strokeWidth={2} fill="url(#g-aktif)" fillOpacity={1}
              dot={false} activeDot={{ r: 6, fill: WARNA.biru, stroke: '#fff', strokeWidth: 2 }} animationBegin={200} animationDuration={1300} />
            <Area name="Akurasi rata-rata" type="monotone" dataKey="akurasi" stroke={WARNA.utama} strokeWidth={2.5} fill="url(#g-akurasi)" fillOpacity={1}
              connectNulls={false} dot={false} activeDot={{ r: 6, fill: WARNA.utama, stroke: '#fff', strokeWidth: 2 }} animationDuration={1300} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </KartuGrafik>
  )
}

// ------------------------------------------------------------------ 2. latihan per anak (bar bertumpuk + legenda fokus)

function LatihanPerAnak({ d, onAnak }: { d: DataPantau; onAnak: (id: string) => void }) {
  const [fokus, setFokus] = useState<string | null>(null)
  const [kunci, setKunci] = useState(false)
  const data = d.students.map((s) => ({ id: s.id, nama: s.nickname, benar: s.correct, belum: s.attempts - s.correct, akurasi: s.accuracy, menit: s.minutes }))
  const warna = (k: string, asli: string) => (fokus === null || fokus === k ? asli : '#efe9da')
  return (
    <KartuGrafik judul="Latihan per Anak" sub={`${d.days} hari terakhir · ketuk batang untuk membuka anak`}>
      <div className="g-tinggi">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 10, right: 8, left: -18, bottom: 0 }} barCategoryGap="22%">
            <defs><Gradasi id="g-benar" warna={WARNA.utama} bawah="#f4a340" atas={1} /></defs>
            <CartesianGrid strokeDasharray="3 3" stroke={WARNA.garis} />
            <XAxis dataKey="nama" tickLine={false} axisLine={false} tick={SUMBU} interval={0} />
            <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={SUMBU} />
            <Tooltip
              cursor={{ fill: 'rgba(247, 203, 80, 0.12)' }}
              content={({ active, payload }) => {
                const s = payload?.[0]?.payload as (typeof data)[number] | undefined
                if (!active || !s) return null
                return <KotakInfo judul={s.nama} baris={[['Benar', s.benar, WARNA.utama], ['Belum benar', s.belum, WARNA.netral], ['Akurasi', `${s.akurasi}%`], ['Menit', s.menit]]} />
              }}
            />
            <Legend
              iconType="circle" iconSize={9} wrapperStyle={{ fontSize: 12, color: WARNA.teks, cursor: 'pointer' }}
              onMouseEnter={(p) => { if (!kunci) setFokus(String(p.dataKey)) }}
              onMouseLeave={() => { if (!kunci) setFokus(null) }}
              onClick={(p) => {
                const k = String(p.dataKey)
                if (fokus === k && kunci) { setFokus(null); setKunci(false) } else { setFokus(k); setKunci(true) }
              }}
            />
            <Bar name="Benar" dataKey="benar" stackId="a" fill={warna('benar', 'url(#g-benar)')} stroke="#fff" strokeWidth={1} cursor="pointer"
              onClick={(e) => onAnak((e as unknown as { id: string }).id)} animationDuration={900} />
            <Bar name="Belum benar" dataKey="belum" stackId="a" fill={warna('belum', WARNA.netral)} stroke="#fff" strokeWidth={1} radius={[4, 4, 0, 0]} cursor="pointer"
              onClick={(e) => onAnak((e as unknown as { id: string }).id)} animationDuration={900} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </KartuGrafik>
  )
}

// ------------------------------------------------------------------ 3. progres peta (radial)

function ProgresPeta({ d, onAnak }: { d: DataPantau; onAnak: (id: string) => void }) {
  // Cincin terluar = anak pertama. Lebih dari 8 anak: cincin terlalu tipis, jadi pakai batang mendatar.
  const urut = [...d.students].sort((a, b) => b.progresPeta - a.progresPeta)
  if (urut.length > 8) {
    return (
      <KartuGrafik judul="Progres Peta" sub="Persen latihan peta yang sudah dapat bintang">
        <div className="g-progres">
          {urut.map((s) => (
            <button key={s.id} onClick={() => onAnak(s.id)}>
              <span>{s.nickname}</span>
              <span className="g-progres-bar"><i style={{ width: `${Math.max(2, s.progresPeta)}%` }} /></span>
              <strong>{s.progresPeta}%</strong>
            </button>
          ))}
        </div>
      </KartuGrafik>
    )
  }
  const data = urut.map((s, i) => ({ id: s.id, nama: s.nickname, progres: s.progresPeta, fill: i % 2 ? 'url(#g-cincin2)' : 'url(#g-cincin)', titik: i % 2 ? WARNA.emas : WARNA.utama }))
  return (
    <KartuGrafik judul="Progres Peta" sub="Persen latihan peta yang sudah dapat bintang">
      <div className="g-radial">
        <div className="g-tinggi">
          <ResponsiveContainer width="100%" height="100%">
            <RadialBarChart data={[...data].reverse()} innerRadius="22%" outerRadius="100%" startAngle={90} endAngle={-270} barSize={12}>
              <defs>
                <Gradasi id="g-cincin" warna={WARNA.utama} bawah="#f4a340" atas={1} mendatar />
                <Gradasi id="g-cincin2" warna={WARNA.emas} bawah={WARNA.kuning} atas={1} mendatar />
              </defs>
              <PolarAngleAxis type="number" domain={[0, 100]} tick={false} />
              <RadialBar dataKey="progres" background={{ fill: '#f6efdc' }} cornerRadius={6} cursor="pointer"
                onClick={(e) => onAnak((e as unknown as { id: string }).id)} animationDuration={1000} />
              <Tooltip
                cursor={false}
                content={({ active, payload }) => {
                  const s = payload?.[0]?.payload as (typeof data)[number] | undefined
                  return active && s ? <KotakInfo judul={s.nama} baris={[['Progres peta', `${s.progres}%`]]} /> : null
                }}
              />
            </RadialBarChart>
          </ResponsiveContainer>
        </div>
        <ol className="g-radial-label">
          {data.map((s) => (
            <li key={s.id}><button onClick={() => onAnak(s.id)}><i style={{ background: s.titik }} />{s.nama}<strong>{s.progres}%</strong></button></li>
          ))}
        </ol>
      </div>
    </KartuGrafik>
  )
}

// ------------------------------------------------------------------ 4. penguasaan bunyi (radar: kelas vs satu anak)

function PenguasaanBunyi({ d }: { d: DataPantau }) {
  const [anakId, setAnakId] = useState<string | null>(d.students[0]?.id ?? null)
  const anak = d.students.find((s) => s.id === anakId) ?? null
  const data = useMemo(() => d.sounds.map((b) => ({ bunyi: pendek(b.bunyi), nama: namaBunyi(b.bunyi), kelas: b.rata, anak: anak?.bunyi[b.bunyi] ?? 0 })), [d, anak])
  return (
    <KartuGrafik judul="Penguasaan Bunyi" sub="0 = belum dilatih, 100 = sudah bisa">
      <div className="m-pilih-anak kiri g-pilih-kecil">
        {d.students.map((s) => <button key={s.id} className={s.id === anakId ? 'on' : ''} aria-pressed={s.id === anakId} onClick={() => setAnakId(s.id)}>{s.nickname}</button>)}
      </div>
      <div className="g-tinggi tinggi">
        <ResponsiveContainer width="100%" height="100%">
          <RadarChart data={data} outerRadius="78%" margin={{ top: 8, right: 8, bottom: 8, left: 8 }}>
            <PolarGrid stroke={WARNA.garis} />
            <PolarAngleAxis dataKey="bunyi" tick={{ ...SUMBU, fontSize: 13, fontWeight: 700 }} />
            <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
            <Radar name="Rata-rata kelas" dataKey="kelas" stroke={WARNA.biru} strokeWidth={2} fill={WARNA.biru} fillOpacity={0.2} animationDuration={900} />
            {anak && <Radar name={anak.nickname} dataKey="anak" stroke={WARNA.utama} strokeWidth={2.5} fill={WARNA.utama} fillOpacity={0.3}
              dot={{ r: 3.5, fill: WARNA.utama }} animationDuration={900} />}
            <Legend iconType="circle" iconSize={9} wrapperStyle={{ fontSize: 12, color: WARNA.teks }} />
            <Tooltip content={({ active, payload }) => {
              const b = payload?.[0]?.payload as (typeof data)[number] | undefined
              if (!active || !b) return null
              return <KotakInfo judul={b.nama} baris={[...(anak ? [[anak.nickname, b.anak, WARNA.utama] as [string, number, string]] : []), ['Rata-rata kelas', b.kelas, WARNA.biru]]} />
            }} />
          </RadarChart>
        </ResponsiveContainer>
      </div>
    </KartuGrafik>
  )
}

// ------------------------------------------------------------------ 5. lama di level

function LamaLevel({ d, onAnak }: { d: DataPantau; onAnak: (id: string) => void }) {
  // Anak sering tuntas dalam hitungan jam: kalau semua rata-rata di bawah 1 hari, tampilkan dalam jam.
  const rataJam = (l: DataPantau['levels'][number]) => l.rataJamTuntas ?? (l.rataHariTuntas ?? 0) * 24
  const pakaiJam = d.levels.every((l) => rataJam(l) < 24)
  const satuan = pakaiJam ? 'jam' : 'hari'
  const data = d.levels.map((l) => ({ ...l, rata: Math.round((rataJam(l) / (pakaiJam ? 1 : 24)) * 10) / 10 }))
  const anak = [...d.students].filter((s) => s.levelSekarang).sort((a, b) => jamDari(b.levelSekarang!) - jamDari(a.levelSekarang!))
  return (
    <KartuGrafik judul="Lama di Level" sub="Rata-rata hari sampai tuntas (dapat bintang) dan posisi tiap anak sekarang" lebar>
      {data.some((l) => l.rata > 0) && (
        <div className="g-tinggi pendek">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} layout="vertical" margin={{ top: 4, right: 48, left: 8, bottom: 0 }}>
              <defs><Gradasi id="g-level" warna={WARNA.utama} bawah="#f4a340" atas={1} mendatar /></defs>
              <CartesianGrid strokeDasharray="3 3" stroke={WARNA.garis} />
              <XAxis type="number" tickLine={false} axisLine={false} tick={SUMBU} unit={` ${satuan}`} />
              <YAxis type="category" dataKey="title" width={110} tickLine={false} axisLine={false} tick={SUMBU} />
              <Tooltip
                cursor={{ fill: 'rgba(247, 203, 80, 0.12)' }}
                content={({ active, payload }) => {
                  const l = payload?.[0]?.payload as (typeof data)[number] | undefined
                  if (!active || !l) return null
                  return <KotakInfo judul={l.title} baris={[['Rata-rata sampai tuntas', l.rataHariTuntas === null ? '-' : `${l.rata} ${satuan}`, WARNA.utama], ['Sudah tuntas', `${l.tuntas} anak`], ['Masih berjalan', `${l.berjalan} anak`]]} />
                }}
              />
              <Bar dataKey="rata" fill="url(#g-level)" radius={[0, 6, 6, 0]} barSize={16}
                label={{ position: 'right', fill: WARNA.teks, fontSize: 11, formatter: (v: unknown) => (Number(v) ? `${v} ${satuan}` : '') }} animationDuration={900} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
      <table className="g-tabel-level">
        <thead><tr><th>Anak</th><th>Level terakhir</th><th>Lama di level</th></tr></thead>
        <tbody>
          {anak.map((s) => {
            const l = s.levelSekarang!
            const macet = l.status === 'berjalan' && jamDari(l) >= 7 * 24
            return (
              <tr key={s.id} className={macet ? 'macet' : ''} onClick={() => onAnak(s.id)}>
                <td><button onClick={() => onAnak(s.id)}>{s.nickname}</button></td>
                <td>{l.title}{l.status === 'tuntas' ? ' ✓' : ''}</td>
                <td>{l.status === 'tuntas' ? `tuntas dalam ${durasi(jamDari(l))}` : `${durasi(jamDari(l))}, belum tuntas`}{macet ? ' ⚠' : ''}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </KartuGrafik>
  )
}

// ------------------------------------------------------------------ 6. tabel per level peta (geser dengan panah)

const ISI_SEL: Record<Status, string> = { sudah_bisa: '✓', hampir_bisa: '•', sedang_dilatih: '·', belum_dilatih: '' }
const ARTI_PETA: Record<Status, string> = {
  sudah_bisa: 'Sudah bisa (3 bintang)', hampir_bisa: 'Hampir bisa (1-2 bintang)', sedang_dilatih: 'Sedang dilatih', belum_dilatih: 'Belum dilatih',
}

/** Sama dengan web orang tua: 3 bintang = sudah bisa, 1-2 = hampir bisa, dicoba tanpa bintang = sedang dilatih. */
function statusLatihan(x?: { stars: number; attempts: number }): Status {
  if (!x) return 'belum_dilatih'
  if (x.stars >= 3) return 'sudah_bisa'
  if (x.stars >= 1) return 'hampir_bisa'
  return x.attempts > 0 ? 'sedang_dilatih' : 'belum_dilatih'
}

/**
 * Status tiap latihan per anak, satu halaman per level peta web anak (Huruf Vokal, Huruf Konsonan,
 * Suku Kata, Kata 2 Suku Kata; 5 latihan tiap level). Panah untuk pindah level.
 */
function TabelBunyiLevel({ d, onAnak }: { d: DataPantau; onAnak: (id: string) => void }) {
  const halaman = d.peta ?? []
  const [ke, setKe] = useState(0)
  if (!halaman.length) return null // backend lama
  const h = halaman[Math.min(ke, halaman.length - 1)]!

  return (
    <KartuGrafik judul="Latihan per Level" sub="Bintang terbaik tiap latihan peta · ketuk nama untuk membuka anak">
      <div className="g-geser">
        <button onClick={() => setKe(Math.max(0, ke - 1))} disabled={ke === 0} aria-label="Level sebelumnya">‹</button>
        <div aria-live="polite">
          <b>Level {ke + 1}</b>
          <span>{h.nama}</span>
        </div>
        <button onClick={() => setKe(Math.min(halaman.length - 1, ke + 1))} disabled={ke >= halaman.length - 1} aria-label="Level berikutnya">›</button>
      </div>
      <div className="g-titik-halaman">
        {halaman.map((x, i) => <button key={x.nama} className={i === ke ? 'on' : ''} onClick={() => setKe(i)} aria-label={`Level ${i + 1}: ${x.nama}`} />)}
      </div>
      <div className="g-tabel-level-peta">
        <table className="g-tabel">
          <thead>
            <tr><th />{h.items.map((it) => <th key={it.id}>{it.text}</th>)}</tr>
          </thead>
          <tbody>
            {d.students.map((s) => (
              <tr key={s.id}>
                <th><button className="g-nama" onClick={() => onAnak(s.id)}>{s.nickname}</button></th>
                {h.items.map((it) => {
                  const x = s.petaItem?.[it.id]
                  const st = statusLatihan(x)
                  const info = x?.attempts ? `${x.stars} bintang, ${x.attempts} kali latihan` : 'belum dilatih'
                  return <td key={it.id}><span className={`g-sel ${st}`} title={`${it.text}: ${info}`}>{ISI_SEL[st]}</span></td>
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="g-legenda">
        {(Object.keys(ARTI_PETA) as Status[]).map((st) => <span key={st}><span className={`g-sel kecil ${st}`}>{ISI_SEL[st]}</span>{ARTI_PETA[st]}</span>)}
      </div>
    </KartuGrafik>
  )
}

// ------------------------------------------------------------------ 7. membaca bibir (Tebak Bibir)

/** Akurasi Tebak Bibir per anak + pasangan yang paling sering tertukar. Bicara = oranye, memahami = biru. */
function MembacaBibir({ d, onAnak }: { d: DataPantau; onAnak: (id: string) => void }) {
  const data = d.students.map((s) => ({ id: s.id, nama: s.nickname, akurasi: s.tebak?.akurasi ?? 0, jawab: s.tebak?.jawab ?? 0, benar: s.tebak?.benar ?? 0 }))
  const adaData = data.some((x) => x.jawab > 0)
  return (
    <KartuGrafik judul="Membaca Bibir" sub={`Tebak Bibir ${d.days} hari terakhir: seberapa paham anak saat melihat ucapan orang`} lebar>
      {!adaData ? (
        <p className="m-teks">Belum ada yang bermain Tebak Bibir. Ajak anak membukanya dari halaman level di peta, atau orang tua dari Beranda.</p>
      ) : (
        <div className="g-bibir">
          <div className="g-tinggi">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} margin={{ top: 16, right: 8, left: -18, bottom: 0 }} barCategoryGap="28%">
                <defs><Gradasi id="g-bibir" warna={WARNA.biru} bawah="#8cc4f0" atas={1} /></defs>
                <CartesianGrid strokeDasharray="3 3" stroke={WARNA.garis} />
                <XAxis dataKey="nama" tickLine={false} axisLine={false} tick={SUMBU} interval={0} />
                <YAxis domain={[0, 100]} ticks={[0, 50, 100]} tickFormatter={(v) => `${v}%`} tickLine={false} axisLine={false} tick={SUMBU} />
                <Tooltip
                  cursor={{ fill: 'rgba(58, 143, 214, 0.08)' }}
                  content={({ active, payload }) => {
                    const x = payload?.[0]?.payload as (typeof data)[number] | undefined
                    if (!active || !x) return null
                    return <KotakInfo judul={x.nama} baris={x.jawab ? [['Benar', `${x.benar} dari ${x.jawab}`, WARNA.biru], ['Akurasi', `${x.akurasi}%`]] : [['Tebak Bibir', 'belum main']]} />
                  }}
                />
                <Bar dataKey="akurasi" fill="url(#g-bibir)" radius={[6, 6, 0, 0]} cursor="pointer"
                  onClick={(e) => onAnak((e as unknown as { id: string }).id)}
                  label={{ position: 'top', fill: WARNA.teks, fontSize: 11, formatter: (v: unknown) => (Number(v) ? `${v}%` : '') }} animationDuration={900} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="g-tertukar">
            <b>Sering tertukar</b>
            {d.tertukar?.length ? (
              <ul>
                {d.tertukar.map((t) => (
                  <li key={`${t.item}-${t.chosen}`}>
                    <span className="g-huruf">{t.item}</span> dikira <span className="g-huruf salah">{t.chosen}</span>
                    <small>{t.jumlah}x</small>
                  </li>
                ))}
              </ul>
            ) : <p className="m-teks kecil">Belum ada yang tertukar.</p>}
            <p className="m-teks kecil">Bunyi seperti m/b/p memang sama di bibir; Tebak Bibir hanya memakai pilihan yang bentuk bibirnya berbeda.</p>
          </div>
        </div>
      )}
    </KartuGrafik>
  )
}
