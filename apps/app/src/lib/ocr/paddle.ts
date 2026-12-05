// Lector de texto PaddleOCR (PP-OCRv4: detector + reconocedor) en ONNX, corre en el propio dispositivo.
// Lee mucho mejor que Tesseract las letras estilizadas de las cartas (títulos con contorno, códigos chicos)
// y además dice DÓNDE está cada línea, lo que usamos para separar las cartas de una foto de lote.
// Este archivo no depende del navegador: recibe `ort` (onnxruntime-web) y pixeles RGBA, así lo probamos en Node.

export type RGBAImage = { data: Uint8ClampedArray | Uint8Array; width: number; height: number };
export type Box = { x: number; y: number; w: number; h: number };
export type OcrLine = Box & { text: string; score: number };

/** Lo mínimo que usamos de onnxruntime (web o node). */
export type OrtLike = {
  Tensor: new (type: "float32", data: Float32Array, dims: number[]) => unknown;
  InferenceSession: { create: (model: ArrayBuffer | Uint8Array | string, opts?: object) => Promise<SessionLike> };
};
type SessionLike = { inputNames: readonly string[]; outputNames: readonly string[]; run: (feeds: Record<string, unknown>) => Promise<Record<string, { data: unknown; dims: readonly number[] }>> };

/** Reescala con interpolación bilineal (sin canvas, para que funcione igual en Node y en el navegador). */
export function resize(img: RGBAImage, w: number, h: number): RGBAImage {
  const out = new Uint8ClampedArray(w * h * 4);
  const sx = img.width / w, sy = img.height / h;
  for (let y = 0; y < h; y++) {
    const fy = Math.max(0, (y + 0.5) * sy - 0.5);
    const y0 = Math.min(img.height - 1, Math.floor(fy)), y1 = Math.min(img.height - 1, y0 + 1), dy = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = Math.max(0, (x + 0.5) * sx - 0.5);
      const x0 = Math.min(img.width - 1, Math.floor(fx)), x1 = Math.min(img.width - 1, x0 + 1), dx = fx - x0;
      for (let c = 0; c < 3; c++) {
        const a = img.data[(y0 * img.width + x0) * 4 + c], b = img.data[(y0 * img.width + x1) * 4 + c];
        const d = img.data[(y1 * img.width + x0) * 4 + c], e = img.data[(y1 * img.width + x1) * 4 + c];
        out[(y * w + x) * 4 + c] = (a * (1 - dx) + b * dx) * (1 - dy) + (d * (1 - dx) + e * dx) * dy;
      }
      out[(y * w + x) * 4 + 3] = 255;
    }
  }
  return { data: out, width: w, height: h };
}

export function crop(img: RGBAImage, b: Box): RGBAImage {
  const x0 = Math.max(0, Math.round(b.x)), y0 = Math.max(0, Math.round(b.y));
  const x1 = Math.min(img.width, Math.round(b.x + b.w)), y1 = Math.min(img.height, Math.round(b.y + b.h));
  const w = Math.max(1, x1 - x0), h = Math.max(1, y1 - y0);
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const src = ((y0 + y) * img.width + x0) * 4;
    out.set(img.data.subarray(src, src + w * 4), y * w * 4);
  }
  return { data: out, width: w, height: h };
}

/** Pasa a tensor NCHW en orden BGR (así se entrenaron los modelos de PaddleOCR). */
function toTensor(img: RGBAImage, mean: number[], std: number[]): Float32Array {
  const { width: w, height: h } = img;
  const t = new Float32Array(3 * w * h);
  for (let i = 0; i < w * h; i++) {
    for (let c = 0; c < 3; c++) {
      const v = img.data[i * 4 + (2 - c)] / 255; // c=0 → B
      t[c * w * h + i] = (v - mean[c]) / std[c];
    }
  }
  return t;
}

/** Cajas de texto a partir del mapa de probabilidad del detector (DBNet), sin OpenCV. */
export function boxesFromMap(prob: Float32Array, w: number, h: number, opts = { thresh: 0.3, boxThresh: 0.55, unclip: 1.6, minSize: 3 }): Box[] {
  const seen = new Uint8Array(w * h);
  const boxes: Box[] = [];
  const stack: number[] = [];
  for (let s = 0; s < w * h; s++) {
    if (seen[s] || prob[s] <= opts.thresh) continue;
    let x0 = w, y0 = h, x1 = 0, y1 = 0, n = 0, sum = 0;
    seen[s] = 1; stack.push(s);
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % w, y = (i - x) / w;
      n++; sum += prob[i];
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x > 0 && !seen[i - 1] && prob[i - 1] > opts.thresh) { seen[i - 1] = 1; stack.push(i - 1); }
      if (x < w - 1 && !seen[i + 1] && prob[i + 1] > opts.thresh) { seen[i + 1] = 1; stack.push(i + 1); }
      if (y > 0 && !seen[i - w] && prob[i - w] > opts.thresh) { seen[i - w] = 1; stack.push(i - w); }
      if (y < h - 1 && !seen[i + w] && prob[i + w] > opts.thresh) { seen[i + w] = 1; stack.push(i + w); }
    }
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    if (Math.min(bw, bh) < opts.minSize || sum / n < opts.boxThresh) continue;
    // "Unclip": el detector marca el centro del texto; se agranda la caja para no cortar letras.
    const d = (bw * bh * opts.unclip) / (2 * (bw + bh));
    boxes.push({ x: x0 - d, y: y0 - d, w: bw + 2 * d, h: bh + 2 * d });
  }
  return boxes;
}

export type PaddleModels = { det: SessionLike; rec: SessionLike; keys: string[] };

export async function loadModels(ort: OrtLike, src: { det: ArrayBuffer | Uint8Array | string; rec: ArrayBuffer | Uint8Array | string; keys: string }, opts: object = {}): Promise<PaddleModels> {
  const [det, rec] = await Promise.all([ort.InferenceSession.create(src.det, opts), ort.InferenceSession.create(src.rec, opts)]);
  // El diccionario: índice 0 es "en blanco" (CTC) y al final va el espacio.
  const keys = ["", ...src.keys.split(/\r?\n/).filter((k, i, a) => k.length > 0 || i < a.length - 1), " "];
  return { det, rec, keys };
}

/** Detecta líneas de texto. `maxSide` controla qué tan chico se ve el texto (más = más lento pero lee letras chicas). */
export async function detect(ort: OrtLike, m: PaddleModels, img: RGBAImage, maxSide = 1280): Promise<Box[]> {
  const k = Math.min(1, maxSide / Math.max(img.width, img.height));
  const w = Math.max(32, Math.round((img.width * k) / 32) * 32), h = Math.max(32, Math.round((img.height * k) / 32) * 32);
  const small = resize(img, w, h);
  const input = new ort.Tensor("float32", toTensor(small, [0.485, 0.456, 0.406], [0.229, 0.224, 0.225]), [1, 3, h, w]);
  const out = await m.det.run({ [m.det.inputNames[0]]: input });
  const prob = out[m.det.outputNames[0]].data as Float32Array;
  const sx = img.width / w, sy = img.height / h;
  return boxesFromMap(prob, w, h).map((b) => ({ x: b.x * sx, y: b.y * sy, w: b.w * sx, h: b.h * sy }));
}

/** Lee el texto de una caja ya recortada. */
export async function recognize(ort: OrtLike, m: PaddleModels, img: RGBAImage): Promise<{ text: string; score: number }> {
  const H = 48;
  const W = Math.max(16, Math.min(1280, Math.ceil((H * img.width) / img.height / 8) * 8));
  const small = resize(img, W, H);
  const input = new ort.Tensor("float32", toTensor(small, [0.5, 0.5, 0.5], [0.5, 0.5, 0.5]), [1, 3, H, W]);
  const out = await m.rec.run({ [m.rec.inputNames[0]]: input });
  const o = out[m.rec.outputNames[0]];
  const data = o.data as Float32Array;
  const [, T, C] = o.dims as number[];
  let text = "", last = 0, sum = 0, n = 0;
  for (let t = 0; t < T; t++) {
    let best = 0, bv = -Infinity;
    for (let c = 0; c < C; c++) { const v = data[t * C + c]; if (v > bv) { bv = v; best = c; } }
    if (best !== 0 && best !== last) { text += m.keys[best] ?? ""; sum += bv; n++; }
    last = best;
  }
  return { text: text.trim(), score: n ? sum / n : 0 };
}

/** Todo junto: encuentra cada línea de texto de la foto y la lee. */
export async function readLines(ort: OrtLike, m: PaddleModels, img: RGBAImage, opts: { maxSide?: number; onProgress?: (p: number) => void; keepEmpty?: boolean } = {}): Promise<OcrLine[]> {
  const boxes = (await detect(ort, m, img, opts.maxSide)).filter((b) => b.w >= b.h * 1.2 && b.h >= 6);
  const lines: OcrLine[] = [];
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    const r = await recognize(ort, m, crop(img, b));
    // keepEmpty: las cajas que no se pudieron leer se guardan (vacías) para releerlas con otro modelo.
    if (r.text || opts.keepEmpty) lines.push({ ...b, ...r });
    opts.onProgress?.((i + 1) / boxes.length);
  }
  return lines;
}

/**
 * Carga solo un reconocedor (sin detector), para releer algunas líneas con otro modelo. `dropFirstKey`:
 * el diccionario de PP-OCRv5 publicado en npm trae una línea de más al inicio.
 */
export async function loadRecognizer(ort: OrtLike, src: { rec: ArrayBuffer | Uint8Array | string; keys: string }, opts: object = {}, dropFirstKey = false) {
  const rec = await ort.InferenceSession.create(src.rec, opts);
  const list = src.keys.split(/\r?\n/);
  const keys = ["", ...(dropFirstKey ? list.slice(1) : list).filter((k, i, a) => k.length > 0 || i < a.length - 1), " "];
  return { rec, keys };
}

/** Las letras que el lector chino (PP-OCRv4) pone cuando en realidad hay japonés. */
export const hasCJK = (s: string) => /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(s);

/**
 * Vuelve a leer con `m` (PP-OCRv5, que sí lee kana) las líneas que elija `pick`. Se queda con la lectura
 * nueva solo si trae texto y no es mucho menos segura que la anterior.
 */
export async function rereadLines(ort: OrtLike, m: { rec: SessionLike; keys: string[] }, img: RGBAImage, lines: OcrLine[], pick: (l: OcrLine) => boolean): Promise<OcrLine[]> {
  const out: OcrLine[] = [];
  for (const l of lines) {
    if (!pick(l)) { if (l.text) out.push(l); continue; }
    const r = await recognize(ort, { det: m.rec, rec: m.rec, keys: m.keys }, crop(img, l));
    if (r.text && r.score >= l.score * 0.8) out.push({ ...l, ...r });
    else if (l.text) out.push(l);
  }
  return out;
}
