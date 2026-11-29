declare module '@jitsi/rnnoise-wasm/dist/rnnoise.js' {
  const buat: (opsi?: { locateFile?: (berkas: string) => string }) => Promise<unknown>;
  export default buat;
}
