// Gráficas ligeras en SVG (sin librerías de gráficas): mini línea para listas y línea con área para fichas.
import { useState } from "react";
import { Text, View, type LayoutChangeEvent } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Line, Path, Stop, Text as SvgText } from "react-native-svg";
import { sheetStyle, type Theme } from "@/theme";
import { locale, tr } from "@/lib/i18n";
import { toLocalX } from "@/lib/web-zoom";

function pathFor(values: number[], w: number, h: number, pad = 2) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const step = values.length > 1 ? (w - pad * 2) / (values.length - 1) : 0;
  const pts = values.map((v, i) => [pad + i * step, pad + (h - pad * 2) * (1 - (v - min) / span)] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const area = `${line} L${pts.at(-1)![0].toFixed(1)},${h} L${pts[0][0].toFixed(1)},${h} Z`;
  return { line, area, pts, min, max };
}

/** Mini gráfica de tendencia. Verde si termina arriba de donde empezó, roja si abajo. */
export function Sparkline({ t, values, width = 80, height = 28 }: { t: Theme; values: number[]; width?: number; height?: number }) {
  const clean = values.filter((v) => Number.isFinite(v));
  if (clean.length < 2) return <View style={{ width, height }} />;
  const color = clean.at(-1)! >= clean[0] ? t.up : t.down;
  const { line } = pathFor(clean, width, height);
  return (
    <Svg width={width} height={height}>
      <Path d={line} stroke={color} strokeWidth={1.75} fill="none" strokeLinejoin="round" strokeLinecap="round" />
    </Svg>
  );
}

/**
 * Gráfica de línea con área. Tiene eje de valores (máx., medio, mín.), fechas abajo, línea de referencia
 * opcional (p. ej. "base 100") y lectura al pasar el mouse o tocar: fecha, valor y cambio contra el inicio.
 */
export function AreaChart({
  t,
  points,
  height = 180,
  format = (v: number) => v.toFixed(2),
  reference,
  unit,
  showChange = true,
}: {
  t: Theme;
  points: { label: string; value: number }[];
  height?: number;
  format?: (v: number) => string;
  /** Línea punteada de referencia con su texto, p. ej. { value: 100, label: "base 100" }. */
  reference?: { value: number; label: string };
  /** Qué mide la gráfica, para la lectura: "puntos", "valor de tu colección"… */
  unit?: string;
  /** Muestra en la lectura el % contra el primer punto (apágalo si el valor ya es un %). */
  showChange?: boolean;
}) {
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  const onLayout = (e: LayoutChangeEvent) => setWidth(Math.round(e.nativeEvent.layout.width));
  const values = points.map((p) => p.value);
  const ok = values.length >= 2 && width > 0;
  const color = values.length >= 2 && values.at(-1)! >= values[0] ? t.up : t.down;
  const id = `g${color.replace("#", "")}`;

  // La escala incluye la línea de referencia si está cerca, para que se vea dónde quedó el valor contra ella.
  const lo = Math.min(...values, ...(reference ? [reference.value] : []));
  const hi = Math.max(...values, ...(reference ? [reference.value] : []));
  const span = hi - lo || Math.abs(hi) * 0.02 || 1;
  const min = lo - span * 0.08;
  const max = hi + span * 0.12;
  const top = 8;
  const bottom = 6;
  const y = (v: number) => top + (height - top - bottom) * (1 - (v - min) / (max - min));
  const step = values.length > 1 ? width / (values.length - 1) : 0;
  const x = (i: number) => Math.min(Math.max(i * step, 3), width - 3);
  const pts = values.map((v, i) => [x(i), y(v)] as const);
  const line = pts.map(([px, py], i) => `${i ? "L" : "M"}${px.toFixed(1)},${py.toFixed(1)}`).join(" ");
  const area = ok ? `${line} L${pts.at(-1)![0].toFixed(1)},${height} L${pts[0][0].toFixed(1)},${height} Z` : "";
  const ticks = [max - (max - min) * 0.1, (max + min) / 2, min + (max - min) * 0.1];

  const pick = (px: number) => {
    if (!ok) return;
    setHover(Math.min(values.length - 1, Math.max(0, Math.round(px / (step || 1)))));
  };
  // Web: posición del mouse dentro de la gráfica (con el zoom de pantallas anchas, ver web-zoom.ts); celular: locationX.
  const at = (e: { nativeEvent: object }) => {
    const n = e.nativeEvent as { offsetX?: number; locationX?: number; clientX?: number; target?: unknown };
    const web = n.clientX !== undefined ? toLocalX(n.target as Element | null, n.clientX) : null;
    pick(web ?? n.offsetX ?? n.locationX ?? 0);
  };

  const h = hover !== null && hover < points.length ? hover : null;
  const tipW = 168;
  const tipLeft = h !== null ? Math.min(Math.max(pts[h][0] - tipW / 2, 0), Math.max(width - tipW, 0)) : 0;
  const changeAt = h !== null && values[0] ? (values[h] / values[0] - 1) * 100 : null;
  // Etiquetas de fecha: inicio, medio y fin (si hay suficientes puntos).
  const mid = points.length >= 5 ? Math.floor((points.length - 1) / 2) : null;

  return (
    <View onLayout={onLayout} style={{ width: "100%", gap: 4 }}>
      {values.length < 2 ? (
        <Text style={{ color: t.muted, fontSize: 13 }}>{tr("Aún no hay suficientes semanas para la gráfica.")}</Text>
      ) : (
        <>
          {ok && (
            <View style={{ height }}>
              <Svg width={width} height={height}>
                <Defs>
                  <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor={color} stopOpacity={0.28} />
                    <Stop offset="1" stopColor={color} stopOpacity={0} />
                  </LinearGradient>
                </Defs>
                {ticks.map((v, i) => (
                  <Line key={i} x1={0} x2={width} y1={y(v)} y2={y(v)} stroke={t.border} strokeWidth={1} strokeOpacity={0.6} />
                ))}
                {reference && (
                  <Line x1={0} x2={width} y1={y(reference.value)} y2={y(reference.value)} stroke={t.muted} strokeWidth={1} strokeDasharray="4 4" />
                )}
                <Path d={area} fill={`url(#${id})`} />
                <Path d={line} stroke={color} strokeWidth={2.25} fill="none" strokeLinejoin="round" strokeLinecap="round" />
                {values.length <= 14 &&
                  pts.map(([px, py], i) => <Circle key={i} cx={px} cy={py} r={i === values.length - 1 ? 4 : 2.5} fill={color} stroke={t.card} strokeWidth={1.5} />)}
                {ticks.map((v, i) => (
                  <SvgText key={`t${i}`} x={4} y={y(v) - 4} fill={t.muted} fontSize={10} fontFamily={"system-ui, -apple-system, Segoe UI, Roboto, sans-serif"}>{format(v)}</SvgText>
                ))}
                {reference && (
                  <SvgText x={width - 4} y={y(reference.value) - 4} fill={t.muted} fontSize={10} fontFamily={"system-ui, -apple-system, Segoe UI, Roboto, sans-serif"} textAnchor="end">{reference.label}</SvgText>
                )}
                {h !== null && (
                  <>
                    <Line x1={pts[h][0]} x2={pts[h][0]} y1={0} y2={height} stroke={t.text} strokeOpacity={0.35} strokeWidth={1} />
                    <Circle cx={pts[h][0]} cy={pts[h][1]} r={5} fill={color} stroke={t.card} strokeWidth={2} />
                  </>
                )}
              </Svg>
              {/* Capa transparente encima: mouse (web) o dedo (celular) para leer cada punto. */}
              <View
                style={{ position: "absolute", left: 0, top: 0, width, height, cursor: "crosshair" } as object}
                {...({ onPointerMove: at, onPointerDown: at, onPointerLeave: () => setHover(null) } as object)}
                onStartShouldSetResponder={() => true}
                onMoveShouldSetResponder={() => true}
                onResponderGrant={at}
                onResponderMove={at}
                onResponderRelease={() => setHover(null)}
                role="img"
                accessibilityLabel={tr("Gráfica: de {v} el {label} a {v2} el {label2}", { v: format(values[0]), label: points[0].label, v2: format(values.at(-1)!), label2: points.at(-1)!.label })}
              />
              {h !== null && (
                <View
                  pointerEvents="none"
                  style={{
                    position: "absolute", top: 0, left: tipLeft, width: tipW, ...sheetStyle(t),
                    borderRadius: 10, borderWidth: 1, borderColor: t.border, paddingHorizontal: 10, paddingVertical: 6,
                  }}
                >
                  <Text style={{ color: t.muted, fontSize: 11 }}>{tr("Semana del {label}", { label: points[h].label })}</Text>
                  <Text style={{ color: t.text, fontSize: 15, fontWeight: "700" }}>
                    {format(values[h])}{unit ? <Text style={{ color: t.muted, fontSize: 11, fontWeight: "400" }}> {unit}</Text> : null}
                  </Text>
                  {showChange && h > 0 && changeAt !== null && (
                    <Text style={{ color: t.muted, fontSize: 11 }}>
                      <Text style={{ color: changeAt >= 0 ? t.up : t.down, fontWeight: "700" }}>
                        {changeAt >= 0 ? "+" : ""}{changeAt.toFixed(1)}%
                      </Text>{" "}{tr("desde el {date}", { date: points[0].label })}
                    </Text>
                  )}
                </View>
              )}
            </View>
          )}
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Text style={{ color: t.muted, fontSize: 11 }}>{points[0].label}</Text>
            {mid !== null && <Text style={{ color: t.muted, fontSize: 11 }}>{points[mid].label}</Text>}
            <Text style={{ color: t.muted, fontSize: 11 }}>{points.at(-1)!.label}</Text>
          </View>
        </>
      )}
    </View>
  );
}

/** Etiqueta corta de semana: "30 nov". */
export function weekLabel(iso: string) {
  const d = new Date(iso.slice(0, 10) + "T12:00:00Z");
  return d.toLocaleDateString(locale(), { day: "numeric", month: "short", timeZone: "UTC" }).replace(".", "");
}
