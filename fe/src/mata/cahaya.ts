/**
 * Kecerahan rata-rata frame kamera (0-255). Browser tidak bisa membaca lux dengan andal
 * (AmbientLightSensor hampir tidak didukung), jadi dihitung dari piksel video yang diperkecil.
 */

// ponytail: ambang kasar dari uji di beberapa ruangan; kalibrasi ulang di HP murah kalau sering salah.
export const CAHAYA = { gelap: 60, silau: 225 } as const;

export type KondisiCahaya = 'gelap' | 'silau' | 'ok';

/** Rata-rata luma (Rec. 601) dari data RGBA. */
export function rataLuma(rgba: Uint8ClampedArray): number {
  let jumlah = 0;
  const n = rgba.length / 4;
  for (let i = 0; i < rgba.length; i += 4) {
    jumlah += 0.299 * rgba[i]! + 0.587 * rgba[i + 1]! + 0.114 * rgba[i + 2]!;
  }
  return n > 0 ? jumlah / n : 0;
}

export function kondisiCahaya(luma: number): KondisiCahaya {
  if (luma < CAHAYA.gelap) return 'gelap';
  if (luma > CAHAYA.silau) return 'silau';
  return 'ok';
}

let kanvas: HTMLCanvasElement | null = null;

/** Kecerahan frame video saat ini. Canvas 32x24 supaya murah dijalankan berkala. */
export function kecerahan(video: HTMLVideoElement): number {
  kanvas ??= Object.assign(document.createElement('canvas'), { width: 32, height: 24 });
  const ctx = kanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return 128;
  // Hanya separuh tengah gambar (tempat wajah), supaya jendela terang di belakang tidak menipu.
  const w = video.videoWidth;
  const h = video.videoHeight;
  ctx.drawImage(video, w / 4, h / 4, w / 2, h / 2, 0, 0, kanvas.width, kanvas.height);
  return rataLuma(ctx.getImageData(0, 0, kanvas.width, kanvas.height).data);
}
