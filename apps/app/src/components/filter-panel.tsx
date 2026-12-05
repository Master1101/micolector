import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Chip } from "@/components/chip";
import { ChipRail } from "@/components/chip-rail";
import { api, type FilterOptions, type SearchFilters } from "@/lib/api";
import { useCurrency } from "@/lib/currency";
import type { Theme } from "@/theme";
import { tr } from "@/lib/i18n";

/** Panel de filtros extra: rareza, set, variante, rango de precio y solo cartas. */
export function FilterPanel({
  t,
  filters,
  onChange,
  lockedSet,
  sidebar,
}: {
  t: Theme;
  filters: SearchFilters;
  onChange: (patch: Partial<SearchFilters>) => void;
  /** Dentro de la página de un set: opciones solo de ese set y sin selector de set. */
  lockedSet?: boolean;
  /** En la barra lateral: sin marco propio y los chips bajan de renglón en vez de deslizarse. */
  sidebar?: boolean;
}) {
  const s = useMemo(() => styles(t), [t]);
  const [options, setOptions] = useState<FilterOptions | null>(null);
  const [setQuery, setSetQuery] = useState("");
  // La API filtra en USD; el usuario escribe en la moneda que eligió.
  const { currency, rate } = useCurrency();
  const fx = rate ?? 1;
  const shown = (usd?: number) => (usd === undefined ? "" : String(Math.round(usd * fx * 100) / 100));
  const [min, setMin] = useState(shown(filters.min));
  const [max, setMax] = useState(shown(filters.max));

  useEffect(() => {
    setOptions(null);
    const set = lockedSet ? filters.set : undefined;
    if (filters.game) api.filters(filters.game, set).then(setOptions).catch(() => setOptions(null));
  }, [filters.game, lockedSet, lockedSet ? filters.set : undefined]);

  useEffect(() => {
    setMin(shown(filters.min));
    setMax(shown(filters.max));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters.min, filters.max, fx]);

  const applyPrice = () => {
    const parse = (v: string) => (v.trim() === "" || isNaN(Number(v)) ? undefined : Number(v) / fx);
    onChange({ min: parse(min), max: parse(max) });
  };

  const sets = useMemo(() => {
    const all = options?.sets ?? [];
    const term = setQuery.trim().toLowerCase();
    return (term ? all.filter((x) => x.name.toLowerCase().includes(term)) : all).slice(0, 30);
  }, [options, setQuery]);
  const selectedSet = options?.sets.find((x) => x.id === filters.set);
  // Función (no componente) para que la fila no se vuelva a montar y conserve su desplazamiento.
  const row = (children: ReactNode) =>
    sidebar ? <View style={s.wrapChips}>{children}</View> : <ChipRail t={t}>{children}</ChipRail>;

  return (
    <View style={sidebar ? s.bare : s.panel}>
      <Text style={s.label}>{tr("Precio ({v})", { v: currency })}</Text>
      <View style={s.row}>
        <TextInput
          style={s.priceInput}
          placeholder={tr("Mín.")}
          placeholderTextColor={t.muted}
          keyboardType="decimal-pad"
          value={min}
          onChangeText={setMin}
          onBlur={applyPrice}
          onSubmitEditing={applyPrice}
        />
        <Text style={s.muted}>{tr("a")}</Text>
        <TextInput
          style={s.priceInput}
          placeholder={tr("Máx.")}
          placeholderTextColor={t.muted}
          keyboardType="decimal-pad"
          value={max}
          onChangeText={setMax}
          onBlur={applyPrice}
          onSubmitEditing={applyPrice}
        />
      </View>


      {!filters.game ? (
        <Text style={s.muted}>{tr("Elige un juego para filtrar por rareza, set o variante.")}</Text>
      ) : !options ? (
        <Text style={s.muted}>{tr("Cargando opciones…")}</Text>
      ) : (
        <>
          <Text style={s.label}>{tr("Rareza")}</Text>
          {row(<>
            <Chip t={t} label={tr("Todas")} active={!filters.rarity} onPress={() => onChange({ rarity: undefined })} />
            {options.rarities.map((r) => (
              <Chip key={r.value} t={t} label={r.value} active={filters.rarity === r.value} onPress={() => onChange({ rarity: r.value })} />
            ))}
          </>)}

          <Text style={s.label}>{tr("Variante")}</Text>
          {row(<>
            <Chip t={t} label={tr("Todas")} active={!filters.variant} onPress={() => onChange({ variant: undefined })} />
            {options.variants.map((v) => (
              <Chip key={v.value} t={t} label={v.value} active={filters.variant === v.value} onPress={() => onChange({ variant: v.value })} />
            ))}
          </>)}

          {lockedSet ? null : <Text style={s.label}>{tr("Set")}</Text>}
          {lockedSet ? null : selectedSet ? (
            <View style={s.row}>
              <Chip t={t} label={`${selectedSet.name}  ✕`} active onPress={() => onChange({ set: undefined })} />
            </View>
          ) : (
            <>
              <TextInput
                style={s.input}
                placeholder={tr("Buscar entre {length} sets…", { length: options.sets.length })}
                placeholderTextColor={t.muted}
                value={setQuery}
                onChangeText={setSetQuery}
              />
              <ScrollView style={s.setList} nestedScrollEnabled>
                {sets.map((x) => (
                  <Pressable key={x.id} onPress={() => { onChange({ set: x.id }); setSetQuery(""); }} style={s.setItem}>
                    <Text style={s.setName} numberOfLines={1}>{x.name}</Text>
                    {x.published_on && <Text style={s.small}>{x.published_on.slice(0, 4)}</Text>}
                  </Pressable>
                ))}
              </ScrollView>
            </>
          )}
        </>
      )}
    </View>
  );
}

const styles = (t: Theme) =>
  StyleSheet.create({
    bare: { gap: 8 },
    wrapChips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
    panel: { backgroundColor: t.card, borderColor: t.border, borderWidth: 1, borderRadius: 12, padding: 12, gap: 8 },
    label: { color: t.text, fontWeight: "600", fontSize: 13, marginTop: 4 },
    muted: { color: t.muted, fontSize: 13 },
    small: { color: t.muted, fontSize: 12 },
    row: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
    chips: { gap: 8 },
    priceInput: {
      width: 96, color: t.text, borderWidth: 1, borderColor: t.border, borderRadius: 8,
      paddingHorizontal: 10, paddingVertical: 8, backgroundColor: t.bg,
    },
    input: {
      color: t.text, borderWidth: 1, borderColor: t.border, borderRadius: 8,
      paddingHorizontal: 10, paddingVertical: 8, backgroundColor: t.bg,
    },
    toggle: { flexDirection: "row", alignItems: "center", gap: 8 },
    box: { width: 18, height: 18, borderRadius: 4, borderWidth: 1.5, borderColor: t.muted },
    boxOn: { backgroundColor: t.accent, borderColor: t.accent },
    setList: { maxHeight: 240 },
    setItem: {
      flexDirection: "row", justifyContent: "space-between", gap: 8, paddingVertical: 7,
      borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.border,
    },
    setName: { color: t.text, fontSize: 14, flex: 1 },
  });
