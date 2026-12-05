// Piezas compartidas de búsqueda y portafolio: fila de lista, tarjeta de cuadrícula y selector de vista.
import type { ReactNode } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { CardImage } from "@/components/card-image";
import { ChangeBadge } from "@/components/chip";
import { CheckIcon, GridIcon, ListIcon } from "@/components/icons";
import type { Theme } from "@/theme";
import { pressed } from "@/lib/a11y";
import { useContentWidth } from "@/lib/layout";
import { tr } from "@/lib/i18n";

export type ViewMode = "list" | "grid";
const KEY = "micolector.view";

export function readViewMode(): ViewMode {
  if (Platform.OS !== "web") return "list";
  try {
    return globalThis.localStorage?.getItem(KEY) === "grid" ? "grid" : "list";
  } catch {
    return "list";
  }
}

export function saveViewMode(v: ViewMode) {
  if (Platform.OS !== "web") return;
  try {
    globalThis.localStorage?.setItem(KEY, v);
  } catch {
    // sin almacenamiento
  }
}

/** Columnas y ancho de cada tarjeta de la cuadrícula (el contenido mide hasta 900 px, con 16 px a cada lado y 8 entre tarjetas). */
/** `reserved`: ancho ocupado por otra columna (p. ej. la barra de filtros a la derecha). */
export function useGridColumns(reserved = 0) {
  const width = useContentWidth();
  const inner = Math.min(width - reserved, 900) - 32;
  const cols = Math.max(2, Math.min(5, Math.floor(inner / 165)));
  return { cols, tileWidth: Math.floor((inner - 8 * (cols - 1)) / cols) };
}

export function ViewToggle({ t, view, onChange }: { t: Theme; view: ViewMode; onChange: (v: ViewMode) => void }) {
  const btn = (v: ViewMode, icon: ReactNode, label: string) => (
    <Pressable
      key={v}
      accessibilityRole="button"
      accessibilityLabel={label}
      {...pressed(view === v)}
      onPress={() => onChange(v)}
      style={{ paddingHorizontal: 10, paddingVertical: 6, backgroundColor: view === v ? t.accent : "transparent" }}
    >
      {icon}
    </Pressable>
  );
  return (
    <View style={{ flexDirection: "row", borderWidth: 1, borderColor: t.border, borderRadius: 8, overflow: "hidden", backgroundColor: t.card }}>
      {btn("list", <ListIcon color={view === "list" ? t.accentText : t.text} />, tr("Vista de lista"))}
      {btn("grid", <GridIcon color={view === "grid" ? t.accentText : t.text} />, tr("Vista de cuadrícula"))}
    </View>
  );
}

export interface ProductViewProps {
  t: Theme;
  href: string;
  image: string | null;
  title: string;
  line1: string;
  line2?: string;
  price: string;
  change: number | null;
  note?: string | null; // variante, cantidad…
  /** Sin ventas: el precio es el del listado más barato y se marca con ⚠. */
  listed?: boolean;
  /** En modo selección, tocar marca o desmarca en lugar de abrir la ficha. */
  selecting?: boolean;
  selected?: boolean;
  onToggle?: () => void;
  onLongPress?: () => void;
  footer?: ReactNode;
}

function Check({ t, on }: { t: Theme; on: boolean }) {
  return (
    <View style={{
      width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: "center", justifyContent: "center",
      borderColor: on ? t.accent : t.muted, backgroundColor: on ? t.accent : t.card,
    }}>
      {on && <CheckIcon color={t.accentText} />}
    </View>
  );
}

/** Precio con ⚠ delante cuando no hay ventas y es el del listado. */
export const priceText = (p: Pick<ProductViewProps, "price" | "listed">) => (p.listed ? `⚠ ${p.price}` : p.price);
const priceLabel = (p: ProductViewProps) => (p.listed ? tr("{price}, sin ventas, precio de listado", { price: p.price }) : p.price);

function usePress(p: ProductViewProps) {
  const router = useRouter();
  return () => (p.selecting ? p.onToggle?.() : router.push(p.href as never));
}

export function ProductRow(p: ProductViewProps) {
  const s = styles(p.t);
  const onPress = usePress(p);
  return (
    <Pressable onPress={onPress} onLongPress={p.onLongPress} style={[s.row, p.selected && s.selected]}
      accessibilityRole={p.selecting ? "checkbox" : "link"}
      aria-checked={p.selecting ? !!p.selected : undefined}
      accessibilityLabel={`${p.title}, ${p.line1}, ${priceLabel(p)}`}
    >
      {p.selecting && <Check t={p.t} on={!!p.selected} />}
      <CardImage url={p.image} style={s.thumb} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.name} numberOfLines={2}>{p.title}</Text>
        <Text style={s.muted} numberOfLines={1}>{p.line1}</Text>
        {p.line2 ? <Text style={s.muted} numberOfLines={1}>{p.line2}</Text> : null}
        {p.footer}
      </View>
      <View style={s.priceCol}>
        <Text style={[s.price, p.listed && s.listed]}>{priceText(p)}</Text>
        <ChangeBadge t={p.t} value={p.change} />
        {p.listed ? <Text style={[s.small, s.listed]}>{tr("Sin ventas · listado")}</Text> : null}
        {p.note ? <Text style={s.small}>{p.note}</Text> : null}
      </View>
    </Pressable>
  );
}

export function ProductTile(p: ProductViewProps & { width: number }) {
  const s = styles(p.t);
  const onPress = usePress(p);
  return (
    <Pressable onPress={onPress} onLongPress={p.onLongPress} style={[s.tile, { width: p.width }, p.selected && s.selected]}
      accessibilityRole={p.selecting ? "checkbox" : "link"}
      aria-checked={p.selecting ? !!p.selected : undefined}
      accessibilityLabel={`${p.title}, ${p.line1}, ${priceLabel(p)}`}
    >
      <View>
        <CardImage url={p.image} style={s.tileImage} />
        {p.selecting && <View style={{ position: "absolute", top: 6, right: 6 }}><Check t={p.t} on={!!p.selected} /></View>}
      </View>
      <Text style={s.tileName} numberOfLines={2}>{p.title}</Text>
      <Text style={s.small} numberOfLines={1}>{p.line1}</Text>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 4, flexWrap: "wrap" }}>
        <Text style={[s.tilePrice, p.listed && s.listed]}>{priceText(p)}</Text>
        <ChangeBadge t={p.t} value={p.change} />
      </View>
      {p.listed ? <Text style={[s.small, s.listed]} numberOfLines={1}>{tr("Sin ventas · listado")}</Text> : null}
      {p.note ? <Text style={s.small} numberOfLines={1}>{p.note}</Text> : null}
      {p.footer}
    </Pressable>
  );
}

const styles = (t: Theme) =>
  StyleSheet.create({
    row: {
      flexDirection: "row", alignItems: "center", gap: 12, padding: 10,
      backgroundColor: t.card, borderRadius: 12, borderWidth: 1, borderColor: t.border,
    },
    // Lo seleccionado se pinta de lavanda (fondo y borde) para que se note de un vistazo.
    selected: { borderColor: t.accent, borderWidth: 2, backgroundColor: "rgba(179, 157, 255, 0.2)" },
    thumb: { width: 52, height: 72, borderRadius: 4 },
    name: { color: t.text, fontSize: 15, fontWeight: "600" },
    muted: { color: t.muted, fontSize: 13 },
    small: { color: t.muted, fontSize: 11 },
    priceCol: { alignItems: "flex-end", minWidth: 84, gap: 2 },
    price: { color: t.text, fontFamily: t.display, fontSize: 16, fontWeight: "700" },
    tile: { backgroundColor: t.card, borderRadius: 12, borderWidth: 1, borderColor: t.border, padding: 8, gap: 3 },
    tileImage: { width: "100%", aspectRatio: 0.72, borderRadius: 6 },
    tileName: { color: t.text, fontSize: 13, fontWeight: "600", minHeight: 34 },
    tilePrice: { color: t.text, fontSize: 14, fontWeight: "700" },
    listed: { color: t.gold },
  });
