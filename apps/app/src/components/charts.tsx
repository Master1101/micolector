// Gráficas ligeras en SVG (sin librerías de gráficas): mini línea para listas y línea con área para fichas.
import { useState } from "react";
import { Text, View, type LayoutChangeEvent } from "react-native";
import Svg, { Defs, LinearGradient, Line, Path, Stop } from "react-native-svg";
import type { Theme } from "@/theme";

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

/** Gráfica de línea con área y etiquetas de máximo, mínimo y fechas. Se adapta al ancho disponible. */
export function AreaChart({
  t,
  points,
  height = 180,
  format = (v: number) => v.toFixed(2),
}: {
  t: Theme;
  points: { label: string; value: number }[];
  height?: number;
  format?: (v: number) => string;
}) {
  const [width, setWidth] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setWidth(Math.round(e.nativeEvent.layout.width));
  const values = points.map((p) => p.value);
  const ok = values.length >= 2 && width > 0;
  const color = values.length >= 2 && values.at(-1)! >= values[0] ? t.up : t.down;
  const chart = ok ? pathFor(values, width, height, 6) : null;
  const id = `g${color.replace("#", "")}`;

  return (
    <View onLayout={onLayout} style={{ width: "100%", gap: 4 }}>
      {values.length < 2 ? (
        <Text style={{ color: t.muted, fontSize: 13 }}>Aún no hay suficientes semanas para la gráfica.</Text>
      ) : (
        <>
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Text style={{ color: t.muted, fontSize: 11 }}>máx. {format(Math.max(...values))}</Text>
          </View>
          {chart && (
            <Svg width={width} height={height}>
              <Defs>
                <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor={color} stopOpacity={0.28} />
                  <Stop offset="1" stopColor={color} stopOpacity={0} />
                </LinearGradient>
              </Defs>
              <Line x1={0} y1={height - 0.5} x2={width} y2={height - 0.5} stroke={t.border} strokeWidth={1} />
              <Path d={chart.area} fill={`url(#${id})`} />
              <Path d={chart.line} stroke={color} strokeWidth={2.25} fill="none" strokeLinejoin="round" strokeLinecap="round" />
            </Svg>
          )}
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Text style={{ color: t.muted, fontSize: 11 }}>{points[0].label}</Text>
            <Text style={{ color: t.muted, fontSize: 11 }}>mín. {format(Math.min(...values))}</Text>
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
  return d.toLocaleDateString("es-MX", { day: "numeric", month: "short", timeZone: "UTC" }).replace(".", "");
}
