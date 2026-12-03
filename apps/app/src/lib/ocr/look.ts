// "Huella" visual de una carta para desempatar versiones con el mismo nombre (normal, arte alterno,
// promo…). Se usa solo la zona del arte (el marco y el texto son iguales en todas las versiones), se
// reduce a una cuadrícula de 12×10 en color Lab y cada canal se normaliza (la luz de la foto cambia
// mucho). Como el recorte de la foto es aproximado, se prueban corrimientos y escalas pequeñas.
// En las 4 fotos sueltas de prueba eligió bien la versión en 3 de 4: es una ayuda para ordenar, la
// decisión final la toma el usuario viendo las fotos.
import { crop, resize, type Box, type RGBAImage } from "./paddle";

const W = 12, H = 10;
/** Zona del arte dentro de la carta (fracciones de ancho y alto). */
const ART = { x0: 0.05, y0: 0.06, x1: 0.95, y1: 0.62 };
export type Look = Float32Array;

/** sRGB (0..255) → Lab aproximado. */
function lab(r: number, g: number, b: number): [number, number, number] {
  const f = (c: number) => { c /= 255; return c > 0.04045 ? ((c + 0.055) / 1.055) ** 2.4 : c / 12.92; };
  const R = f(r), G = f(g), B = f(b);
  const x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.9505, y = R * 0.2126 + G * 0.7152 + B * 0.0722, z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.089;
  const t = (v: number) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);
  return [116 * t(y) - 16, 500 * (t(x) - t(y)), 200 * (t(y) - t(z))];
}

/** Huella del arte de una carta ya recortada (la imagen completa es la carta). */
export function lookOf(card: RGBAImage): Look {
  const art = crop(card, { x: card.width * ART.x0, y: card.height * ART.y0, w: card.width * (ART.x1 - ART.x0), h: card.height * (ART.y1 - ART.y0) });
  const s = resize(art, W, H);
  const out = new Float32Array(W * H * 3);
  for (let i = 0; i < W * H; i++) {
    const [L, a, b] = lab(s.data[i * 4], s.data[i * 4 + 1], s.data[i * 4 + 2]);
    out[i * 3] = L; out[i * 3 + 1] = a; out[i * 3 + 2] = b;
  }
  for (let c = 0; c < 3; c++) {
    let sum = 0, sq = 0;
    for (let i = 0; i < W * H; i++) { sum += out[i * 3 + c]; sq += out[i * 3 + c] ** 2; }
    const n = W * H, mean = sum / n, sd = Math.sqrt(Math.max(1e-3, sq / n - mean * mean));
    for (let i = 0; i < W * H; i++) out[i * 3 + c] = (out[i * 3 + c] - mean) / sd;
  }
  return out;
}

/** Huellas de la carta de la foto con varios corrimientos/escalas del recorte aproximado. */
export function looksInPhoto(photo: RGBAImage, box: Box): Look[] {
  const out: Look[] = [];
  for (const s of [0.9, 1, 1.1]) {
    for (const dx of [-0.05, 0, 0.05]) {
      for (const dy of [-0.05, 0, 0.05]) {
        const w = box.w * s, h = box.h * s;
        const cx = box.x + box.w / 2 + dx * box.w, cy = box.y + box.h / 2 + dy * box.h;
        out.push(lookOf(crop(photo, { x: cx - w / 2, y: cy - h / 2, w, h })));
      }
    }
  }
  return out;
}

/** Parecido (correlación, -1..1) entre la carta de la foto (sus varias huellas) y una del catálogo. */
export function lookSimilarity(photo: Look[], ref: Look): number {
  let best = -1;
  for (const p of photo) {
    let dot = 0;
    for (let i = 0; i < ref.length; i++) dot += p[i] * ref[i];
    best = Math.max(best, dot / ref.length);
  }
  return best;
}
