// Juegos de Buscar como fichas en varias filas. Si no caben en MAX_ROWS filas (celular), se ven las que
// quepan y el resto va en "Más juegos ▾", una lista que se abre desde abajo, en el mismo orden (popularidad).
import { useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, Text, View, type LayoutChangeEvent } from "react-native";
import { Chip } from "@/components/chip";
import { CheckIcon } from "@/components/icons";
import type { Game } from "@/lib/api";
import { sheetStyle, type Theme } from "@/theme";
import { tr } from "@/lib/i18n";

const MAX_ROWS = 3;
const GAP = 8;

export function GameChips({ t, games, active, onPick }: {
  t: Theme; games: Game[]; active: number | undefined; onPick: (id: number | undefined) => void;
}) {
  // Posición de cada ficha (con todas a la vista) medida en una copia invisible; el botón "más" también.
  const [tops, setTops] = useState<Record<number, number>>({});
  const [rights, setRights] = useState<Record<number, number>>({});
  const [boxWidth, setBoxWidth] = useState(0);
  const [moreWidth, setMoreWidth] = useState(0);
  const [open, setOpen] = useState(false);

  const all = useMemo(() => [{ id: -1, name: tr("Todos los juegos"), products: 0 } as Game, ...games], [games]);
  const measured = all.every((g) => tops[g.id] !== undefined);

  // Cuántas fichas caben en las primeras MAX_ROWS filas dejando lugar para el botón "más".
  const shown = useMemo(() => {
    if (!measured) return all.length;
    const rowTops = [...new Set(all.map((g) => tops[g.id]))].sort((a, b) => a - b);
    if (rowTops.length <= MAX_ROWS) return all.length;
    const lastTop = rowTops[MAX_ROWS - 1];
    let n = all.findIndex((g) => tops[g.id] > lastTop);
    // En la última fila visible, quita fichas hasta que quepa el botón.
    while (n > 1 && tops[all[n - 1].id] === lastTop && rights[all[n - 1].id] + GAP + moreWidth > boxWidth) n--;
    return n;
  }, [measured, all, tops, rights, boxWidth, moreWidth]);

  const visible = all.slice(0, shown);
  const hidden = all.slice(shown);
  const activeHidden = hidden.find((g) => g.id === active);

  const chip = (g: Game) => (
    <Chip key={g.id} t={t} label={g.name} active={g.id === -1 ? !active : active === g.id}
      onPress={() => onPick(g.id === -1 ? undefined : g.id)} />
  );

  return (
    <View onLayout={(e: LayoutChangeEvent) => setBoxWidth(e.nativeEvent.layout.width)}>
      {/* Copia invisible con todas las fichas para medir filas (cambia con el ancho de la pantalla). */}
      <View aria-hidden style={{ position: "absolute", left: 0, right: 0, top: 0, opacity: 0, pointerEvents: "none" }}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: GAP }}>
          {all.map((g) => (
            <View key={g.id} onLayout={(e) => {
              const { y, x, width } = e.nativeEvent.layout;
              setTops((p) => (p[g.id] === y ? p : { ...p, [g.id]: y }));
              setRights((p) => (p[g.id] === x + width ? p : { ...p, [g.id]: x + width }));
            }}>
              <Chip t={t} label={g.name} active={false} onPress={() => {}} />
            </View>
          ))}
          <View onLayout={(e) => setMoreWidth(e.nativeEvent.layout.width)}>
            <MoreButton t={t} label={games.find((g) => g.id === active)?.name} count={99} on={false} onPress={() => {}} />
          </View>
        </View>
      </View>

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: GAP, opacity: measured ? 1 : 0 }}>
        {visible.map(chip)}
        {hidden.length > 0 && (
          <MoreButton t={t} label={activeHidden?.name} count={hidden.length} on={!!activeHidden} onPress={() => setOpen(true)} />
        )}
      </View>

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable onPress={() => setOpen(false)} style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" }}>
          <Pressable onPress={() => {}} style={{
            ...sheetStyle(t), borderTopLeftRadius: 18, borderTopRightRadius: 18, borderWidth: 1, borderColor: t.border,
            maxHeight: "70%", paddingTop: 8, paddingBottom: 16, width: "100%", maxWidth: 560, alignSelf: "center",
          }}>
            <View style={{ alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: t.border, marginBottom: 8 }} />
            <Text style={{ color: t.muted, fontSize: 12, paddingHorizontal: 20, paddingBottom: 6 }}>{tr("Más juegos · por popularidad")}</Text>
            <ScrollView>
              {hidden.map((g) => {
                const on = active === g.id;
                return (
                  <Pressable
                    key={g.id}
                    onPress={() => { setOpen(false); onPick(g.id); }}
                    accessibilityRole="button"
                    aria-selected={on}
                    style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 20, paddingVertical: 13, gap: 10 }}
                  >
                    <Text style={{ color: on ? t.accent : t.text, fontSize: 15, flex: 1, fontWeight: on ? "700" : "400" }}>{g.name}</Text>
                    {on && <CheckIcon color={t.accent} size={18} />}
                  </Pressable>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

/** Ficha que abre la lista: "+12 juegos ▾", o el nombre del juego elegido si está escondido. */
function MoreButton({ t, label, count, on, onPress }: { t: Theme; label?: string; count: number; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      aria-expanded={false}
      accessibilityLabel={tr("Más juegos ({count})", { count })}
      style={{
        paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1,
        borderColor: on ? t.accent : t.border, backgroundColor: on ? t.accent : "transparent", borderStyle: on ? "solid" : "dashed",
      }}
    >
      <Text style={{ color: on ? t.accentText : t.muted, fontSize: 13 }}>{label ?? tr("+{count} juegos", { count })} ▾</Text>
    </Pressable>
  );
}
