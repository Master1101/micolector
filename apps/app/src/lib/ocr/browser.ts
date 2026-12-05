// Carga del lector en el navegador: onnxruntime-web y los modelos de PaddleOCR desde jsDelivr (gratis,
// con caché del navegador). Solo se descargan la primera vez que alguien escanea (~16 MB).
import { crop, hasCJK, loadModels, loadRecognizer, readLines, rereadLines, resize, type OcrLine, type OrtLike, type PaddleModels, type RGBAImage } from "./paddle";
import { lookOf, looksInPhoto, lookSimilarity, type Look } from "./look";

const ORT_VERSION = "1.22.0"; // igual que en apps/api/package.json
// En la web publicada el motor sale de nuestro dominio (scripts/copy-ort.mjs; la CSP no deja correr scripts de
// otros sitios). En desarrollo (expo start) no existe esa copia y se usa jsDelivr.
const ORT_BASE = __DEV__ ? `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_VERSION}/dist/` : "/vendor/ort/";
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

// Segundo lector, PP-OCRv5 multilenguaje (~16 MB): el de arriba no trae kana y lee el japonés como chino.
// Solo se baja cuando la foto parece japonesa. Es PaddleOCR (Apache-2.0) redistribuido en npm.
const V5 = "https://cdn.jsdelivr.net/npm/pdfmarkdown-ppocrv5-models@1.0.0/recognition/";
let v5: ReturnType<typeof loadRecognizer> | null = null;
function loadJapanese(ort: OrtGlobal) {
  v5 ??= (async () => {
    const [rec, keys] = await Promise.all([
      fetchBytes(`${V5}PP-OCRv5_mobile_rec_infer.onnx`),
      fetch(`${V5}ppocrv5_dict.txt`).then((r) => r.text()),
    ]);
    return loadRecognizer(ort, { rec, keys }, { executionProviders: ["wasm"] }, true);
  })().catch((e) => { v5 = null; throw e; });
  return v5;
}

/**
 * Lee todas las líneas de texto de la foto. Si hay japonés (4 líneas o más con letras chinas/kana), relee
 * esas líneas y las que no se pudieron leer con el lector que sí entiende kana (`onJapanese` avisa).
 */
export async function readPhoto(image: RGBAImage, onProgress?: (p: number) => void, onJapanese?: () => void): Promise<OcrLine[]> {
  const { ort, models } = await loadReader();
  const lines = await readLines(ort, models, image, { maxSide: 1280, onProgress, keepEmpty: true });
  if (lines.filter((l) => hasCJK(l.text)).length < 4) return lines.filter((l) => l.text);
  try {
    onJapanese?.();
    const ja = await loadJapanese(ort);
    return await rereadLines(ort, ja, image, lines, (l) => !l.text || hasCJK(l.text));
  } catch {
    return lines.filter((l) => l.text);
  }
}

/**
 * Lee de cerca un pedazo de la foto (ampliado hasta 3 veces): ahí sí salen los códigos chiquitos.
 * `full` es la foto a más resolución (decodePhoto con 2600) y `scale` cuánto más grande es que la de trabajo.
 */
export async function readZone(full: RGBAImage, scale: number, box: { x: number; y: number; w: number; h: number }): Promise<string[]> {
  const { ort, models } = await loadReader();
  const c = crop(full, { x: box.x * scale, y: box.y * scale, w: box.w * scale, h: box.h * scale });
  if (c.width < 8 || c.height < 8) return [];
  const k = Math.min(3, 1600 / Math.max(c.width, c.height));
  const big = resize(c, Math.round(c.width * k), Math.round(c.height * k));
  const lines = await readLines(ort, models, big, { maxSide: 1600 });
  return lines.map((l) => l.text);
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
