// Filtros del portafolio, como en Buscar: tipo, orden, juego, set, rareza, variante y precio.
// Todo se filtra en el teléfono/navegador porque el portafolio ya viene completo.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Chip } from "@/components/chip";
import { ChipRail } from "@/components/chip-rail";
import type { PortfolioItem } from "@/lib/api";
import { useCurrency } from "@/lib/currency";
import type { Theme } from "@/theme";
import { tr } from "@/lib/i18n";

export type PortfolioSort = "value_desc" | "value_asc" | "change_desc" | "change_asc" | "recent" | "name";
type Kind = "all" | "cards" | "sealed";

export interface PortfolioFilter {
  q?: string;
  kind?: Kind;
  sort?: PortfolioSort;
  game?: string;
  set?: number;
  rarity?: string;
  variant?: string;
  /** Precio por pieza en USD. */
  min?: number;
  max?: number;
}

const SORTS: { value: PortfolioSort; label: string }[] = [
  { value: "value_desc", label: tr("Valor: más alto") },
  { value: "value_asc", label: tr("Valor: más bajo") },
  { value: "change_desc", label: tr("Más subieron") },
  { value: "change_asc", label: tr("Más bajaron") },
  { value: "recent", label: tr("Agregadas hace poco") },
  { value: "name", label: tr("Nombre A-Z") },
];
const KINDS: { value: Kind; label: string }[] = [
  { value: "all", label: tr("Todo") },
  { value: "cards", label: tr("Cartas") },
  { value: "sealed", label: tr("Sellado") },
];

/** Cuántos filtros (sin contar orden ni texto) están puestos. */
export function activeCount(f: PortfolioFilter) {
  return [f.kind && f.kind !== "all" ? 1 : undefined, f.game, f.set, f.rarity, f.variant, f.min, f.max].filter((v) => v !== undefined).length;
}

export function applyPortfolioFilter(items: PortfolioItem[], f: PortfolioFilter) {
  const q = f.q?.trim().toLowerCase();
  const out = items.filter((i) =>
    (!q || i.name.toLowerCase().includes(q) || i.set_name.toLowerCase().includes(q) || (i.number ?? "").toLowerCase().includes(q)) &&
    (!f.kind || f.kind === "all" || (f.kind === "cards") === i.is_card) &&
    (!f.game || i.game_name === f.game) &&
    (f.set === undefined || i.set_id === f.set) &&
    (!f.rarity || i.rarity === f.rarity) &&
    (!f.variant || i.sub_type === f.variant) &&
    (f.min === undefined || (i.market ?? 0) >= f.min) &&
    (f.max === undefined || (i.market ?? Infinity) <= f.max),
  );
  const total = (i: PortfolioItem) => (i.market ?? 0) * i.quantity;
  const ch = (i: PortfolioItem, dir: 1 | -1) => (i.change_pct == null ? -Infinity : dir * i.change_pct);
  const sorters: Record<PortfolioSort, (a: PortfolioItem, b: PortfolioItem) => number> = {
    value_desc: (a, b) => total(b) - total(a),
    value_asc: (a, b) => total(a) - total(b),
    change_desc: (a, b) => ch(b, 1) - ch(a, 1),
    change_asc: (a, b) => ch(b, -1) - ch(a, -1),
    recent: (a, b) => b.added_at.localeCompare(a.added_at),
    name: (a, b) => a.name.localeCompare(b.name, "es"),
  };
  return out.sort(sorters[f.sort ?? "value_desc"]);
}

function distinct<T>(values: (T | null | undefined)[]) {
  return [...new Set(values.filter((v): v is T => v != null && v !== ""))];
}

/** Chips de tipo y de orden (en celular van arriba en filas deslizables). */
export function KindChips({ t, f, onChange }: { t: Theme; f: PortfolioFilter; onChange: (p: Partial<PortfolioFilter>) => void }) {
  return <>{KINDS.map((k) => <Chip key={k.value} t={t} label={k.label} active={(f.kind ?? "all") === k.value} onPress={() => onChange({ kind: k.value })} />)}</>;
}
export function SortChips({ t, f, onChange }: { t: Theme; f: PortfolioFilter; onChange: (p: Partial<PortfolioFilter>) => void }) {
  return <>{SORTS.map((o) => <Chip key={o.value} t={t} label={o.label} active={(f.sort ?? "value_desc") === o.value} onPress={() => onChange({ sort: o.value })} />)}</>;
}

/** Juego, set, rareza, variante y precio. `sidebar`: chips que bajan de renglón; si no, filas deslizables en un recuadro. */
export function PortfolioFilterPanel({
  t, items, f, onChange, sidebar,
}: { t: Theme; items: PortfolioItem[]; f: PortfolioFilter; onChange: (p: Partial<PortfolioFilter>) => void; sidebar?: boolean }) {
  const s = useMemo(() => styles(t), [t]);
  const { currency, rate } = useCurrency();
  const fx = rate ?? 1;
  const shown = (usd?: number) => (usd === undefined ? "" : String(Math.round(usd * fx * 100) / 100));
  const [min, setMin] = useState(shown(f.min));
  const [max, setMax] = useState(shown(f.max));
  const [setQuery, setSetQuery] = useState("");
  useEffect(() => {
    setMin(shown(f.min));
    setMax(shown(f.max));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f.min, f.max, fx]);
  const applyPrice = () => {
    const parse = (v: string) => (v.trim() === "" || isNaN(Number(v)) ? undefined : Number(v) / fx);
    onChange({ min: parse(min), max: parse(max) });
  };

  // Las opciones salen de lo que tienes; al elegir juego (o set) se acotan.
  const inGame = f.game ? items.filter((i) => i.game_name === f.game) : items;
  const inSet = f.set !== undefined ? inGame.filter((i) => i.set_id === f.set) : inGame;
  const games = distinct(items.map((i) => i.game_name)).sort();
  const sets = useMemo(() => {
    const m = new Map<number, { id: number; name: string; n: number }>();
    for (const i of inGame) {
      const x = m.get(i.set_id) ?? { id: i.set_id, name: i.set_name, n: 0 };
      x.n += i.quantity;
      m.set(i.set_id, x);
    }
    return [...m.values()].sort((a, b) => b.n - a.n);
  }, [inGame]);
  const term = setQuery.trim().toLowerCase();
  const setList = (term ? sets.filter((x) => x.name.toLowerCase().includes(term)) : sets).slice(0, 40);
  const selectedSet = sets.find((x) => x.id === f.set);
  const rarities = distinct(inSet.map((i) => i.rarity)).sort();
  const variants = distinct(inSet.map((i) => i.sub_type)).sort();

  const row = (children: ReactNode) => (sidebar ? <View style={s.wrap}>{children}</View> : <ChipRail t={t}>{children}</ChipRail>);

  return (
    <View style={sidebar ? s.bare : s.panel}>
      {games.length > 1 && <>
        <Text style={s.label}>{tr("Juego")}</Text>
        {row(<>
          <Chip t={t} label={tr("Todos")} active={!f.game} onPress={() => onChange({ game: undefined, set: undefined, rarity: undefined, variant: undefined })} />
          {games.map((g) => (
            <Chip key={g} t={t} label={g} active={f.game === g} onPress={() => onChange({ game: g, set: undefined, rarity: undefined, variant: undefined })} />
          ))}
        </>)}
      </>}

      <Text style={s.label}>{tr("Set")}</Text>
      {selectedSet ? (
        <View style={s.wrap}>
          <Chip t={t} label={`${selectedSet.name}  ✕`} active onPress={() => onChange({ set: undefined, rarity: undefined, variant: undefined })} />
        </View>
      ) : (
        <>
          {sets.length > 6 && (
            <TextInput style={s.input} placeholder={tr("Buscar entre tus {length} sets…", { length: sets.length })} placeholderTextColor={t.muted} value={setQuery} onChangeText={setSetQuery} />
          )}
          <ScrollView style={{ maxHeight: 200 }} nestedScrollEnabled>
            {setList.map((x) => (
              <Pressable key={x.id} onPress={() => { onChange({ set: x.id }); setSetQuery(""); }} style={s.setItem}>
                <Text style={s.setName} numberOfLines={1}>{x.name}</Text>
                <Text style={s.small}>{x.n}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </>
      )}

      {rarities.length > 0 && <>
        <Text style={s.label}>{tr("Rareza")}</Text>
        {row(<>
          <Chip t={t} label={tr("Todas")} active={!f.rarity} onPress={() => onChange({ rarity: undefined })} />
          {rarities.map((r) => <Chip key={r} t={t} label={r} active={f.rarity === r} onPress={() => onChange({ rarity: r })} />)}
        </>)}
      </>}

      {variants.length > 1 && <>
        <Text style={s.label}>{tr("Variante")}</Text>
        {row(<>
          <Chip t={t} label={tr("Todas")} active={!f.variant} onPress={() => onChange({ variant: undefined })} />
          {variants.map((v) => <Chip key={v} t={t} label={v} active={f.variant === v} onPress={() => onChange({ variant: v })} />)}
        </>)}
      </>}

      <Text style={s.label}>{tr("Precio por pieza ({v})", { v: currency })}</Text>
      <View style={s.priceRow}>
        <TextInput style={s.priceInput} placeholder={tr("Mín.")} placeholderTextColor={t.muted} keyboardType="decimal-pad"
          value={min} onChangeText={setMin} onBlur={applyPrice} onSubmitEditing={applyPrice} />
        <Text style={s.small}>{tr("a")}</Text>
        <TextInput style={s.priceInput} placeholder={tr("Máx.")} placeholderTextColor={t.muted} keyboardType="decimal-pad"
          value={max} onChangeText={setMax} onBlur={applyPrice} onSubmitEditing={applyPrice} />
      </View>
    </View>
  );
}

const styles = (t: Theme) =>
  StyleSheet.create({
    bare: { gap: 8 },
    panel: { backgroundColor: t.card, borderColor: t.border, borderWidth: 1, borderRadius: 12, padding: 12, gap: 8 },
    wrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
    label: { color: t.text, fontWeight: "600", fontSize: 13, marginTop: 4 },
    small: { color: t.muted, fontSize: 12 },
    priceRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    priceInput: {
      width: 96, color: t.text, borderWidth: 1, borderColor: t.border, borderRadius: 8,
      paddingHorizontal: 10, paddingVertical: 8, backgroundColor: t.bg,
    },
    input: {
      color: t.text, borderWidth: 1, borderColor: t.border, borderRadius: 8,
      paddingHorizontal: 10, paddingVertical: 8, backgroundColor: t.bg,
    },
    setItem: {
      flexDirection: "row", justifyContent: "space-between", gap: 8, paddingVertical: 7,
      borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.border,
    },
    setName: { color: t.text, fontSize: 14, flex: 1 },
  });
