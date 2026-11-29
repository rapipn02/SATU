import wasmUrl from '@jitsi/rnnoise-wasm/dist/rnnoise.wasm?url';

/**
 * Deteksi suara manusia (VAD) dengan RNNoise, di perangkat. Audio TIDAK disaring: penilai tetap
 * memakai sinyal asli (lihat KENDALA_MIKROFON), RNNoise hanya dipakai untuk membaca peluang
 * "ini suara orang" supaya kipas/TV bisa dibedakan dari suara anak.
 */

const UKURAN_FRAME = 480; // RNNoise: 10 ms pada 48 kHz

// Worklet hanya mengumpulkan 480 sampel lalu mengirimnya ke thread utama.
const KODE_WORKLET = `
registerProcessor('satu-vad', class extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(${UKURAN_FRAME}); this.n = 0; }
  process(masuk) {
    const c = masuk[0] && masuk[0][0];
    if (!c) return true;
    for (let i = 0; i < c.length; i++) {
      this.buf[this.n++] = c[i];
      if (this.n === ${UKURAN_FRAME}) { this.port.postMessage(this.buf.slice(0)); this.n = 0; }
    }
    return true;
  }
});`;

interface ModulRnnoise {
  HEAPF32: Float32Array;
  _malloc(byte: number): number;
  _rnnoise_create(): number;
  _rnnoise_process_frame(state: number, keluar: number, masuk: number): number;
}

// Modul + state RNNoise dibuat sekali per halaman, dipakai ulang tiap sesi kamera.
let rnnoise: Promise<{ modul: ModulRnnoise; state: number; ptr: number }> | null = null;

function muatRnnoise() {
  rnnoise ??= import('@jitsi/rnnoise-wasm/dist/rnnoise.js').then(async ({ default: buat }) => {
    const modul = (await buat({ locateFile: () => wasmUrl })) as ModulRnnoise;
    return { modul, state: modul._rnnoise_create(), ptr: modul._malloc(UKURAN_FRAME * 4) };
  });
  rnnoise.catch(() => { rnnoise = null; });
  return rnnoise;
}

export class DeteksiVad {
  /** Peluang suara manusia 0-1, dihaluskan. */
  peluang = 0;
  private node: AudioWorkletNode | null = null;

  /** Gagal (browser lama, wasm tidak termuat) = diam saja; VAD hanya informasi tambahan. */
  async mulai(konteks: AudioContext, sumber: MediaStreamAudioSourceNode): Promise<void> {
    try {
      const { modul, state, ptr } = await muatRnnoise();
      const url = URL.createObjectURL(new Blob([KODE_WORKLET], { type: 'text/javascript' }));
      await konteks.audioWorklet.addModule(url);
      URL.revokeObjectURL(url);
      // Tanpa output: tetap diproses browser walau tidak tersambung ke speaker.
      this.node = new AudioWorkletNode(konteks, 'satu-vad', { numberOfOutputs: 0 });
      this.node.port.onmessage = (e: MessageEvent<Float32Array>) => {
        const heap = modul.HEAPF32.subarray(ptr >> 2, (ptr >> 2) + UKURAN_FRAME);
        // RNNoise mengharapkan skala int16.
        for (let i = 0; i < UKURAN_FRAME; i++) heap[i] = e.data[i]! * 32768;
        const p = modul._rnnoise_process_frame(state, ptr, ptr);
        this.peluang = this.peluang * 0.85 + p * 0.15;
      };
      // ponytail: sample rate perangkat (sering 44,1 kHz) dipakai apa adanya, RNNoise dilatih 48 kHz;
      // cukup untuk lampu informasi. Pakai resampler kalau VAD dipakai untuk menilai.
      sumber.connect(this.node);
    } catch {
      this.node = null;
    }
  }

  get aktif(): boolean {
    return this.node !== null;
  }

  berhenti(): void {
    this.node?.disconnect();
    this.node = null;
    this.peluang = 0;
  }
}
