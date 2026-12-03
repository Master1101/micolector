// Carga del lector en el navegador: onnxruntime-web y los modelos de PaddleOCR desde jsDelivr (gratis,
// con caché del navegador). Solo se descargan la primera vez que alguien escanea (~16 MB).
import { loadModels, readLines, type OcrLine, type OrtLike, type PaddleModels, type RGBAImage } from "./paddle";
import { lookOf, looksInPhoto, lookSimilarity, type Look } from "./look";

const ORT_VERSION = "1.22.0";
const ORT_BASE = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_VERSION}/dist/`;
const MODELS = "https://cdn.jsdelivr.net/npm/@gutenye/ocr-models@1.4.2/assets/";

type OrtGlobal = OrtLike & { env: { wasm: { wasmPaths?: string; numThreads?: number } } };

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src; s.async = true; s.crossOrigin = "anonymous";
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("No se pudo cargar el lector. Revisa tu conexión."));
    document.head.appendChild(s);
  });
}

async function fetchBytes(url: string, onProgress?: (loaded: number) => void): Promise<Uint8Array> {
  const r = await fetch(url);
  if (!r.ok || !r.body) throw new Error("No se pudo descargar el lector. Revisa tu conexión.");
  const reader = r.body.getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); total += value.length; onProgress?.(value.length);
  }
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

let engine: Promise<{ ort: OrtGlobal; models: PaddleModels }> | null = null;

/** Prepara el lector (una vez). `onProgress` recibe 0..1 de la descarga. */
export function loadReader(onProgress?: (p: number) => void) {
  engine ??= (async () => {
    const w = globalThis as unknown as { ort?: OrtGlobal };
    if (!w.ort) await loadScript(`${ORT_BASE}ort.wasm.min.js`);
    const ort = w.ort!;
    ort.env.wasm.wasmPaths = ORT_BASE;
    const TOTAL = 15.6e6;
    let got = 0;
    const tick = (n: number) => { got += n; onProgress?.(Math.min(0.99, got / TOTAL)); };
    const [det, rec, keys] = await Promise.all([
      fetchBytes(`${MODELS}ch_PP-OCRv4_det_infer.onnx`, tick),
      fetchBytes(`${MODELS}ch_PP-OCRv4_rec_infer.onnx`, tick),
      fetch(`${MODELS}ppocr_keys_v1.txt`).then((r) => r.text()),
    ]);
    const models = await loadModels(ort, { det, rec, keys }, { executionProviders: ["wasm"] });
    return { ort, models };
  })().catch((e) => { engine = null; throw e; });
  return engine;
}

/** Abre la foto (respetando la rotación del celular) y la reduce a lo más `maxSide` px. */
export async function decodePhoto(file: Blob, maxSide = 1600): Promise<{ image: RGBAImage; canvas: HTMLCanvasElement }> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" } as ImageBitmapOptions);
  const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * k); canvas.height = Math.round(bmp.height * k);
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close?.();
  const d = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return { image: { data: d.data, width: d.width, height: d.height }, canvas };
}

/** Lee todas las líneas de texto de la foto. */
export async function readPhoto(image: RGBAImage, onProgress?: (p: number) => void): Promise<OcrLine[]> {
  const { ort, models } = await loadReader();
  return readLines(ort, models, image, { maxSide: 1280, onProgress });
}

/** Recorte de la foto como imagen (para mostrar cada carta encontrada). */
export function cropDataUrl(canvas: HTMLCanvasElement, box: { x: number; y: number; w: number; h: number }, height = 180) {
  const c = document.createElement("canvas");
  c.height = height; c.width = Math.round((height * box.w) / box.h);
  c.getContext("2d")!.drawImage(canvas, box.x, box.y, box.w, box.h, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.8);
}

/** Huella de una imagen del catálogo (pasa por nuestra API para poder leer sus pixeles). */
const refCache = new Map<string, Promise<Look | null>>();
export function catalogLook(src: string): Promise<Look | null> {
  let p = refCache.get(src);
  if (!p) {
    p = fetch(src)
      .then((r) => (r.ok ? r.blob() : Promise.reject()))
      .then((b) => decodePhoto(b, 400))
      .then(({ image }) => lookOf(image))
      .catch(() => null);
    refCache.set(src, p);
  }
  return p;
}

export { looksInPhoto, lookSimilarity };
