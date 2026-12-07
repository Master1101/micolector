// Imagen para compartir una carta (solo web): foto, nombre, precio, gráfica y la marca, con los colores del
// tema que tiene elegido la persona. Arriba lleva "Vendo" o "Busco" (en su idioma) para grupos de compra-venta.
// Se dibuja en un <canvas> sin librerías; la foto pasa por nuestra API (/img) para poder leer sus pixeles.
import { proxiedImage } from "@/lib/api";
import { BRAND } from "@/lib/brand";
import type { Theme } from "@/theme";

export type ShareMode = "sell" | "buy";

export type ShareData = {
  mode: ShareMode;
  /** Ya traducido: "VENDO" / "FOR SALE"... */
  badge: string;
  name: string;
  setName: string;
  /** "#OP01-120 · Secret Rare". */
  detail: string;
  /** Variante (Holofoil, Alternate Art...), vacío si es Normal. */
  variant: string;
  priceLabel: string;
  price: string;
  listed: boolean;
  /** Puntos semanales ya convertidos a la moneda de la persona. */
  points: { date: number; value: number }[];
  format: (v: number) => string;
  monthLabel: (d: number) => string;
  imageUrl: string | null;
  footer: string;
  tagline: string;
};

export const SHARE_W = 1200;
export const SHARE_H = 1000;
const BODY = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

/** Colores que trae un degradado CSS ("linear-gradient(120deg, #a 0%, rgba(...) 50%...)"). */
function gradientColors(css: string): string[] {
  return css.match(/#[0-9a-f]{3,8}\b|rgba?\([^)]*\)/gi) ?? [];
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

/** Foto grande de TCGplayer si existe; primero por nuestra API (sin problemas de CORS), luego directo. */
async function cardPhoto(url: string | null): Promise<HTMLImageElement | null> {
  if (!url) return null;
  const big = url.replace(/_200w\.jpg$/, "_400w.jpg");
  const tries = [...new Set([big, url])].flatMap((u) => [proxiedImage(u), u]);
  for (const src of tries) {
    try {
      return await loadImage(src);
    } catch {
      // siguiente intento
    }
  }
  return null;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Corta el texto con "…" para que quepa en el ancho. */
function fit(ctx: CanvasRenderingContext2D, text: string, max: number) {
  if (ctx.measureText(text).width <= max) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > max) s = s.slice(0, -1);
  return `${s.trimEnd()}…`;
}

/** Hasta `lines` renglones; el último se corta con "…". */
function wrap(ctx: CanvasRenderingContext2D, text: string, max: number, lines: number) {
  const words = text.split(/\s+/);
  const out: string[] = [];
  let cur = "";
  for (let i = 0; i < words.length; i++) {
    const next = cur ? `${cur} ${words[i]}` : words[i];
    if (ctx.measureText(next).width <= max || !cur) {
      cur = next;
      continue;
    }
    out.push(cur);
    cur = words[i];
    if (out.length === lines - 1) {
      cur = words.slice(i).join(" ");
      break;
    }
  }
  if (cur) out.push(cur);
  return out.slice(0, lines).map((l, i) => (i === lines - 1 ? fit(ctx, l, max) : l));
}

/** Color con otra transparencia (#rrggbb o rgba). */
function alpha(color: string, a: number) {
  const hex = color.match(/^#([0-9a-f]{6})$/i);
  if (hex) {
    const n = parseInt(hex[1], 16);
    return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
  }
  const m = color.match(/rgba?\(([^,]+),([^,]+),([^,)]+)/i);
  return m ? `rgba(${m[1]},${m[2]},${m[3]}, ${a})` : color;
}

export async function drawShareImage(canvas: HTMLCanvasElement, t: Theme, d: ShareData) {
  canvas.width = SHARE_W;
  canvas.height = SHARE_H;
  const ctx = canvas.getContext("2d")!;
  const display = `${t.display}, ${BODY}`;
  try {
    await document.fonts?.load(`700 40px ${t.display}`);
  } catch {
    // sin la fuente de títulos se usa la del sistema
  }
  const photo = await cardPhoto(d.imageUrl);

  // Fondo: color de la página y manchas de color del tema, como en el sitio.
  ctx.fillStyle = t.base;
  ctx.fillRect(0, 0, SHARE_W, SHARE_H);
  const blobA = t.light ? 0.55 : t.glass ? 0.5 : 0.28;
  const spots: [number, number, number][] = [[140, 120, 620], [1080, 260, 560], [620, 980, 640]];
  t.swatch.forEach((c, i) => {
    const [x, y, r] = spots[i];
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, alpha(c, blobA));
    g.addColorStop(1, alpha(c, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, SHARE_W, SHARE_H);
  });

  // Panel de vidrio.
  const P = { x: 32, y: 32, w: SHARE_W - 64, h: SHARE_H - 112 };
  roundRect(ctx, P.x, P.y, P.w, P.h, 32);
  ctx.fillStyle = t.glass ? t.card : alpha(t.card, 0.82);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = t.borderStrong;
  ctx.stroke();

  const colors = gradientColors(t.gradient);
  const textColors = gradientColors(t.textGradient);
  const grad = (x0: number, x1: number, list: string[]) => {
    const g = ctx.createLinearGradient(x0, 0, x1, 0);
    (list.length ? list : [t.accent]).forEach((c, i, a) => g.addColorStop(a.length > 1 ? i / (a.length - 1) : 0, c));
    return g;
  };

  // "VENDO" / "BUSCO": píldora del color del tema.
  ctx.font = `700 34px ${display}`;
  const badgeW = ctx.measureText(d.badge).width + 56;
  roundRect(ctx, 72, 64, badgeW, 62, 31);
  ctx.fillStyle = t.glass ? t.accent : grad(72, 72 + badgeW, colors);
  ctx.fill();
  ctx.fillStyle = t.accentText;
  ctx.textBaseline = "middle";
  ctx.fillText(d.badge, 100, 96);

  // Marca arriba a la derecha: mini carta foil + el logo de la marca con brillo.
  const [a, b] = BRAND.logo;
  ctx.font = `700 40px ${display}`;
  const wa = ctx.measureText(a).width;
  const wb = ctx.measureText(b).width;
  const right = P.x + P.w - 40;
  const lx = right - wa - wb;
  ctx.save();
  ctx.translate(lx - 28, 92);
  ctx.rotate((-10 * Math.PI) / 180);
  roundRect(ctx, -12, -18, 24, 34, 5);
  ctx.fillStyle = t.glass ? t.accent : grad(-12, 12, colors);
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = t.text;
  ctx.fillText(a, lx, 90);
  ctx.fillStyle = grad(lx + wa, right, textColors);
  ctx.fillText(b, lx + wa, 90);
  ctx.font = `500 18px ${BODY}`;
  ctx.fillStyle = t.muted;
  ctx.textAlign = "right";
  ctx.fillText(d.tagline, right, 126);
  ctx.textAlign = "left";

  // Foto de la carta.
  const I = { x: 72, y: 160, w: 470, h: 656 };
  ctx.save();
  ctx.shadowColor = alpha(t.accent, 0.45);
  ctx.shadowBlur = 40;
  ctx.shadowOffsetY = 12;
  roundRect(ctx, I.x, I.y, I.w, I.h, 22);
  ctx.fillStyle = t.raised;
  ctx.fill();
  ctx.restore();
  if (photo) {
    const scale = Math.min(I.w / photo.width, I.h / photo.height);
    const w = photo.width * scale;
    const h = photo.height * scale;
    const x = I.x + (I.w - w) / 2;
    const y = I.y + (I.h - h) / 2;
    ctx.save();
    roundRect(ctx, x, y, w, h, 20);
    ctx.clip();
    ctx.drawImage(photo, x, y, w, h);
    ctx.restore();
  }

  // Datos de la carta.
  const X = 590;
  const W = P.x + P.w - 40 - X;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = t.text;
  ctx.font = `700 46px ${display}`;
  let y = 210;
  for (const line of wrap(ctx, d.name, W, 2)) {
    ctx.fillText(line, X, y);
    y += 54;
  }
  ctx.font = `500 26px ${BODY}`;
  ctx.fillStyle = t.muted;
  ctx.fillText(fit(ctx, d.setName, W), X, y + 4);
  y += 40;
  if (d.detail) {
    ctx.font = `600 24px ${BODY}`;
    ctx.fillStyle = t.text;
    ctx.fillText(fit(ctx, d.detail, W), X, y + 4);
    y += 40;
  }

  // Precio.
  y += 34;
  ctx.font = `600 24px ${BODY}`;
  ctx.fillStyle = t.muted;
  ctx.fillText(fit(ctx, d.variant ? `${d.priceLabel} · ${d.variant}` : d.priceLabel, W), X, y);
  y += 78;
  ctx.font = `700 76px ${display}`;
  ctx.fillStyle = d.listed ? t.gold : t.text;
  ctx.fillText(fit(ctx, d.price, W), X, y);

  // Gráfica del precio semanal.
  const pts = d.points;
  const C = { x: X, y: Math.max(y + 50, 560), w: W, h: 0 };
  C.h = I.y + I.h - 70 - C.y;
  if (pts.length >= 2 && C.h > 80) {
    const vals = pts.map((p) => p.value);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const span = max - min || 1;
    const up = vals.at(-1)! >= vals[0];
    const line = t.accent;
    const px = (i: number) => C.x + (C.w * i) / (pts.length - 1);
    const py = (v: number) => C.y + 14 + (C.h - 28) * (1 - (v - min) / span);

    // Líneas punteadas de máximo y mínimo con su valor.
    ctx.setLineDash([8, 8]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = alpha(t.muted, 0.6);
    ctx.font = `600 20px ${BODY}`;
    ctx.fillStyle = t.muted;
    for (const v of max === min ? [max] : [max, min]) {
      ctx.beginPath();
      ctx.moveTo(C.x, py(v));
      ctx.lineTo(C.x + C.w, py(v));
      ctx.stroke();
      ctx.fillText(d.format(v), C.x + 4, py(v) + (v === max ? -10 : 26));
    }
    ctx.setLineDash([]);

    const path = () => {
      ctx.beginPath();
      pts.forEach((p, i) => (i ? ctx.lineTo(px(i), py(p.value)) : ctx.moveTo(px(i), py(p.value))));
    };
    path();
    ctx.lineTo(px(pts.length - 1), C.y + C.h);
    ctx.lineTo(C.x, C.y + C.h);
    ctx.closePath();
    const fill = ctx.createLinearGradient(0, C.y, 0, C.y + C.h);
    fill.addColorStop(0, alpha(line, 0.38));
    fill.addColorStop(1, alpha(line, 0));
    ctx.fillStyle = fill;
    ctx.fill();
    path();
    ctx.lineWidth = 5;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.strokeStyle = line;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(px(pts.length - 1), py(vals.at(-1)!), 8, 0, Math.PI * 2);
    ctx.fillStyle = up ? t.up : t.down;
    ctx.fill();

    // Meses abajo: inicio, mitad y fin.
    ctx.font = `600 20px ${BODY}`;
    ctx.fillStyle = t.muted;
    const idx = pts.length >= 3 ? [0, Math.floor((pts.length - 1) / 2), pts.length - 1] : [0, pts.length - 1];
    idx.forEach((i, k) => {
      ctx.textAlign = k === 0 ? "left" : k === idx.length - 1 ? "right" : "center";
      ctx.fillText(d.monthLabel(pts[i].date), px(i), C.y + C.h + 64);
    });
    ctx.textAlign = "left";
  }

  // Pie: marca y dónde ver la carta.
  ctx.font = `500 22px ${BODY}`;
  ctx.fillStyle = t.muted;
  ctx.textAlign = "center";
  ctx.fillText(fit(ctx, d.footer, SHARE_W - 80), SHARE_W / 2, SHARE_H - 34);
  ctx.textAlign = "left";
}

export function canvasBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("sin imagen"))), "image/png"));
}
