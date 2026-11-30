import { DeteksiVad } from './vad';

/** Kenyaringan (RMS) dari satu potong sinyal suara. */
export function hitungRms(sampel: Float32Array): number {
  if (sampel.length === 0) return 0;
  let jumlah = 0;
  for (const v of sampel) jumlah += v * v;
  return Math.sqrt(jumlah / sampel.length);
}

/**
 * Seberapa sering sinyal berganti tanda per sampel (0 sampai 1). Suara bernada seperti
 * vokal bergetar pelan (rendah); desis dan hembusan napas seperti "h" berupa derau (tinggi).
 */
export function hitungZcr(sampel: Float32Array): number {
  let ganti = 0;
  for (let i = 1; i < sampel.length; i++) {
    if ((sampel[i]! >= 0) !== (sampel[i - 1]! >= 0)) ganti++;
  }
  return sampel.length > 1 ? ganti / (sampel.length - 1) : 0;
}

export interface OpsiSuara {
  /** Suara dianggap ada kalau kenyaringan melebihi kebisingan ruangan dikali ini. */
  faktor: number;
  /** Ambang terendah, supaya ruangan yang sangat sunyi tidak membuat napas terhitung suara. */
  ambangMin: number;
  /** Suara dianggap masih ada selama ini setelah kenyaringan turun, supaya tidak berkedip. */
  tahanMs: number;
  /** Hembusan lebih pelan dari suara biasa: dianggap ada kalau melebihi kebisingan dikali ini. */
  faktorNapas: number;
  ambangNapasMin: number;
  /** Zero-crossing rate minimal supaya bunyi dianggap hembusan, bukan suara bernada. */
  zcrNapas: number;
}

export const OPSI_SUARA: OpsiSuara = {
  // Kenyaringan napas kembali 1.6 / 0.006 (1.25 / 0.004 membuat napas hidung lulus sebagai "h").
  // ponytail: syarat ZCR dimatikan (0) karena hembusan ke mikrofon laptop jadi derau rendah (ZCR kecil)
  // dan selalu ditolak; akibatnya "haa" bersuara juga lulus sebagai "h". Naikkan lagi kalau ada data nyata.
  faktor: 2.5, ambangMin: 0.015, tahanMs: 150, faktorNapas: 1.6, ambangNapasMin: 0.006, zcrNapas: 0,
};

/** Memutuskan ada suara atau tidak dari nilai kenyaringan. Tanpa Web Audio, jadi bisa diuji. */
export class PenentuSuara {
  private kebisingan = 0;
  private terakhirAda = -Infinity;

  constructor(private readonly opsi: OpsiSuara = OPSI_SUARA) {}

  aturKebisingan(rms: number): void {
    this.kebisingan = rms;
  }

  get ambang(): number {
    return Math.max(this.kebisingan * this.opsi.faktor, this.opsi.ambangMin);
  }

  /** Ruangan terlalu bising (hasil kalibrasi): anak harus berteriak agar terdeteksi. */
  // ponytail: batas kasar 2x ambangMin; atur dari data kondisi sesi nyata.
  get ruangBising(): boolean {
    return this.kebisingan > this.opsi.ambangMin * 2;
  }

  perbarui(rms: number, t: number): boolean {
    if (rms > this.ambang) this.terakhirAda = t;
    return t - this.terakhirAda <= this.opsi.tahanMs;
  }

  get ambangNapas(): number {
    return Math.max(this.kebisingan * this.opsi.faktorNapas, this.opsi.ambangNapasMin);
  }

  /** Ada hembusan napas: cukup keras di atas kebisingan dan berupa derau, bukan nada. */
  napas(rms: number, zcr: number, t: number): boolean {
    if (rms > this.ambangNapas && zcr >= this.opsi.zcrNapas) this.terakhirNapas = t;
    return t - this.terakhirNapas <= this.opsi.tahanMs;
  }

  private terakhirNapas = -Infinity;
}

/** Mikrofon lewat Web Audio API. */
export class DeteksiSuara {
  private konteks: AudioContext | null = null;
  private analis: AnalyserNode | null = null;
  private penyangga: Float32Array<ArrayBuffer> | null = null;
  private readonly vad = new DeteksiVad();
  readonly penentu: PenentuSuara;

  constructor(opsi: OpsiSuara = OPSI_SUARA) {
    this.penentu = new PenentuSuara(opsi);
  }

  /** Panggil dari penangan klik, karena browser mewajibkan gestur pengguna untuk audio. */
  async mulai(aliran: MediaStream): Promise<void> {
    this.konteks = new AudioContext();
    await this.konteks.resume();
    this.analis = this.konteks.createAnalyser();
    this.analis.fftSize = 1024;
    this.penyangga = new Float32Array(this.analis.fftSize);
    const sumber = this.konteks.createMediaStreamSource(aliran);
    sumber.connect(this.analis);
    void this.vad.mulai(this.konteks, sumber); // dimuat di latar; tidak menahan kamera
  }

  /** Peluang suara manusia 0-1 dari RNNoise (0 kalau VAD tidak jalan). */
  get peluangSuara(): number {
    return this.vad.peluang;
  }

  get vadAktif(): boolean {
    return this.vad.aktif;
  }

  get aktif(): boolean {
    return this.analis !== null;
  }

  rms(): number {
    if (!this.analis || !this.penyangga) return 0;
    this.analis.getFloatTimeDomainData(this.penyangga);
    return hitungRms(this.penyangga);
  }

  /** Mengukur kebisingan ruangan. Minta anak diam selama pengukuran. */
  async kalibrasi(durasiMs = 1000): Promise<number> {
    const nilai: number[] = [];
    const mulai = performance.now();
    while (performance.now() - mulai < durasiMs) {
      nilai.push(this.rms());
      await new Promise((selesai) => setTimeout(selesai, 50));
    }
    const rata = nilai.reduce((a, b) => a + b, 0) / Math.max(nilai.length, 1);
    this.penentu.aturKebisingan(rata);
    return rata;
  }

  adaSuara(t: number): { ada: boolean; rms: number; zcr: number; napas: boolean } {
    const rms = this.rms();
    const zcr = this.penyangga ? hitungZcr(this.penyangga) : 0;
    return { ada: this.penentu.perbarui(rms, t), rms, zcr, napas: this.penentu.napas(rms, zcr, t) };
  }

  async berhenti(): Promise<void> {
    this.vad.berhenti();
    await this.konteks?.close();
    this.konteks = null;
    this.analis = null;
  }
}

/** Pengaturan mikrofon: pengolah otomatis dimatikan karena mengacaukan ambang kenyaringan. */
export const KENDALA_MIKROFON: MediaTrackConstraints = {
  echoCancellation: false,
  noiseSuppression: false,
  autoGainControl: false,
};
