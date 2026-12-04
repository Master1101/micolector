// Lee la etiqueta PSA de la foto de un anuncio de eBay con el mismo lector del escaneo (PaddleOCR en ONNX, ahora en
// Node). La etiqueta está arriba del estuche y trae año, set, número ("#SB01-023"), nombre y versión ("ALTERNATE ART").
// Solo se usa para empatar ventas con cartas; nada de la foto se guarda.
import { readFile, writeFile } from "node:fs/promises";
import { crop, loadModels, readLines, type OrtLike, type PaddleModels } from "../../../app/src/lib/ocr/paddle.js";
import type { LabelReader } from "./apify-psa.js";

/** ¿Las líneas leídas son una etiqueta PSA? (grado "GEM MT 10" / "MINT 9" o el número de certificado). */
export function looksLikeLabel(lines: string[]) {
  const t = lines.join(" ");
  return /\b(gem\s?mt|mint|nm-mt|ex-mt)\b/i.test(t) || /(^|\D)\d{8,10}(\D|$)/.test(t);
}

/** Crea el lector (carga los modelos una vez). Las fotos se bajan solo de i.ebayimg.com. */
export async function createLabelReader(opts: { timeoutMs?: number; cacheFile?: string } = {}): Promise<LabelReader> {
  // Caché opcional en disco (url -> texto) para no volver a leer las mismas fotos al probar.
  const cache: Record<string, string | null> = opts.cacheFile ? JSON.parse(await readFile(opts.cacheFile, "utf8").catch(() => "{}")) : {};
  const save = () => (opts.cacheFile ? writeFile(opts.cacheFile, JSON.stringify(cache)) : Promise.resolve());
  const ort = (await import("onnxruntime-web")) as unknown as OrtLike & { env: { wasm: { numThreads: number } } };
  ort.env.wasm.numThreads = 1;
  const jpeg = (await import("jpeg-js")).default;
  const paths = (await import("@gutenye/ocr-models/node")).default as { detectionPath: string; recognitionPath: string; dictionaryPath: string };
  const models: PaddleModels = await loadModels(ort, {
    det: await readFile(paths.detectionPath),
    rec: await readFile(paths.recognitionPath),
    keys: await readFile(paths.dictionaryPath, "utf8"),
  });
  const read = async (url: string): Promise<string | null> => {
    if (new URL(url).hostname !== "i.ebayimg.com") return null;
    const res = await fetch(url, { signal: AbortSignal.timeout(opts.timeoutMs ?? 20000) });
    if (!res.ok || !/jpe?g/i.test(res.headers.get("content-type") ?? "")) return null;
    const img = jpeg.decode(new Uint8Array(await res.arrayBuffer()), { useTArray: true, formatAsRGBA: true, maxMemoryUsageInMB: 256 });
    // Etiqueta = la franja de arriba. Si la foto es apaisada (estuche de lado o varias fotos), no se intenta.
    if (img.width > img.height * 1.1) return null;
    const top = crop(img, { x: 0, y: 0, w: img.width, h: img.height * 0.22 });
    const lines = (await readLines(ort, models, top)).filter((l) => l.score >= 0.6).map((l) => l.text);
    return looksLikeLabel(lines) ? lines.join(" ") : null;
  };
  return async (url) => {
    if (url in cache) return cache[url];
    const text = await read(url);
    cache[url] = text;
    await save();
    return text;
  };
}
