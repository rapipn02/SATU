/**
 * Grafik bersama (Recharts) untuk aplikasi orang tua dan guru, dengan warna tema RupaKata.
 * Warna sudah divalidasi (skill dataviz): emas + biru lolos uji buta warna dan kontras di atas putih.
 * Teks selalu memakai tinta teks, bukan warna data.
 */
import type { ReactNode } from 'react'
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { Grafik } from './ortu/data'

export const WARNA = {
  utama: '#e8672a', // oranye judul RupaKata: seri utama, mencolok
  biru: '#3a8fd6', // biru langit: seri pembanding
  emas: '#d99a00', // kuning bintang: aksen (selalu dengan label/tooltip; kontras < 3:1)
  netral: '#ecdcbc', // bagian "sisa" / konteks
  kuning: '#f7cb50', // isian tema
  teks: '#5c4a1f',
  pudar: '#b9ad8e',
  garis: '#efe3c6',
}

export const SUMBU = { fontSize: 11, fill: WARNA.teks, fontFamily: 'Poppins, system-ui, sans-serif' }

/** Kotak info saat disentuh: putih berbingkai kuning, seragam di semua grafik. */
export function KotakInfo({ judul, baris }: { judul: ReactNode; baris: [string, ReactNode, string?][] }) {
  return (
    <div className="gr-info">
      <b>{judul}</b>
      {baris.map(([nama, nilai, warna]) => (
        <span key={nama}>
          {warna && <i style={{ background: warna }} />}
          {nama}: <strong>{nilai}</strong>
        </span>
      ))}
    </div>
  )
}

/** Gradasi isian area: warna seri -> transparan. Pakai `fill="url(#id)"`. */
export function Gradasi({ id, warna, bawah, atas = 0.8, mendatar }: { id: string; warna: string; bawah?: string; atas?: number; mendatar?: boolean }) {
  return (
    <linearGradient id={id} x1="0" y1="0" x2={mendatar ? '1' : '0'} y2={mendatar ? '0' : '1'}>
      <stop offset="5%" stopColor={warna} stopOpacity={atas} />
      <stop offset="95%" stopColor={bawah ?? warna} stopOpacity={bawah ? atas : 0} />
    </linearGradient>
  )
}

const BATAS_BENAR = 50 // akurasi >= 50% = dihitung benar (lib/stars di backend)

/** Akurasi bicara per hari satu anak. Hari tanpa latihan = celah, bukan 0%. */
export function GrafikAkurasi({ g }: { g: Grafik }) {
  const data = g.labels.map((label, i) => ({
    hari: label.split(' ')[0],
    label,
    akurasi: g.series.attempts[i] ? g.series.accuracy[i] : null,
    latihan: g.series.attempts[i],
  }))
  const terakhir = data.map((d) => d.akurasi).findLastIndex((v) => v !== null)
  return (
    <div className="m-grafik">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 22, right: 12, left: -12, bottom: 0 }}>
          <defs><Gradasi id="gr-akurasi" warna={WARNA.utama} atas={0.55} /></defs>
          <CartesianGrid strokeDasharray="3 3" stroke={WARNA.garis} />
          <XAxis dataKey="hari" tickLine={false} axisLine={false} tick={SUMBU} />
          <YAxis domain={[0, 100]} ticks={[0, 50, 100]} tickFormatter={(v) => `${v}%`} tickLine={false} axisLine={false} tick={SUMBU} />
          <ReferenceLine y={BATAS_BENAR} stroke="#e6c46a" label={{ value: 'batas benar', position: 'insideTopRight', fill: WARNA.teks, fontSize: 10, fontWeight: 600 }} />
          <Tooltip
            cursor={{ stroke: '#d8c79a' }}
            content={({ active, payload }) => {
              const d = payload?.[0]?.payload as (typeof data)[number] | undefined
              if (!active || !d) return null
              return <KotakInfo judul={d.label} baris={d.latihan ? [['Akurasi', `${d.akurasi}%`], ['Latihan', d.latihan]] : [['Latihan', 'tidak ada']]} />
            }}
          />
          <Area
            type="monotone"
            dataKey="akurasi"
            stroke={WARNA.utama}
            strokeWidth={2.5}
            fill="url(#gr-akurasi)"
            connectNulls={false}
            dot={{ r: 5, fill: WARNA.utama, stroke: '#fff', strokeWidth: 2 }}
            activeDot={{ r: 7, fill: WARNA.utama, stroke: '#fff', strokeWidth: 3 }}
            label={({ x, y, index, value }) => index === terakhir
              ? <text x={x} y={Number(y) - 12} textAnchor="middle" fill={WARNA.teks} fontSize={12} fontWeight={700}>{value}%</text>
              : <g />}
            animationDuration={900}
          />
        </AreaChart>
      </ResponsiveContainer>
      <table className="sr">
        <caption>Akurasi bicara per hari</caption>
        <thead><tr><th>Hari</th><th>Akurasi</th><th>Latihan</th></tr></thead>
        <tbody>{data.map((d) => <tr key={d.label}><td>{d.label}</td><td>{d.akurasi === null ? '-' : `${d.akurasi}%`}</td><td>{d.latihan}</td></tr>)}</tbody>
      </table>
    </div>
  )
}
