// Avance de colección por set: "Tienes X de Y" con barra, en la página del set y en el portafolio.
import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { Link } from "expo-router";
import { api, type PortfolioKey, type SetProgress } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useMoney } from "@/lib/currency";
import { type Theme, holoFill } from "@/theme";
import { tr, trn } from "@/lib/i18n";
import { setPath } from "@/lib/slug";

type Row = SetProgress["sets"][number];

function Bar({ t, owned, total }: { t: Theme; owned: number; total: number }) {
  const ratio = total > 0 ? Math.min(1, owned / total) : 0;
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: total, now: owned }}
      style={{ height: 8, borderRadius: 4, backgroundColor: t.border, overflow: "hidden" }}
    >
      <View style={{ width: `${ratio * 100}%`, height: "100%", ...holoFill() }} />
    </View>
  );
}

/** En la página del set; solo aparece con sesión y si ya tienes al menos una carta del set. */
export function SetProgressBox({ t, setId }: { t: Theme; setId: number }) {
  const { user } = useAuth();
  const money = useMoney();
  const [row, setRow] = useState<Row | null>(null);

  useEffect(() => {
    setRow(null);
    if (!user) return;
    api.portfolioSets(setId).then((r) => setRow(r.sets[0] ?? null)).catch(() => setRow(null));
  }, [user, setId]);

  if (!row) return null;
  const missing = row.total - row.owned;
  return (
    <View style={{ backgroundColor: t.card, borderColor: t.border, borderWidth: 1, borderRadius: 12, padding: 12, gap: 6 }}>
      <Text style={{ color: t.text, fontWeight: "700" }}>
        {tr("Tienes {owned} de {total} cartas ({v}%)", { owned: row.owned, total: row.total, v: Math.round((row.owned / row.total) * 100) })}
      </Text>
      <Bar t={t} owned={row.owned} total={row.total} />
      <Text style={{ color: t.muted, fontSize: 13 }}>
        {missing === 0 ? tr("¡Set completo!") : tr("Te faltan {missing}; completarlo costaría unos {v}.", { missing, v: money(row.missing_value) })}
      </Text>
    </View>
  );
}

function SetRow({ t, r }: { t: Theme; r: Row }) {
  const money = useMoney();
  return (
    <Link href={setPath({ id: r.set_id, name: r.set_name })} style={{ textDecorationLine: "none" }}>
      <View style={{ backgroundColor: t.card, borderColor: t.border, borderWidth: 1, borderRadius: 12, padding: 10, gap: 5, width: "100%" }}>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Text style={{ color: t.text, fontWeight: "600", flex: 1 }} numberOfLines={1}>{r.set_name}</Text>
          <Text style={{ color: t.text, fontWeight: "700" }}>{r.owned}/{r.total}</Text>
        </View>
        <Bar t={t} owned={r.owned} total={r.total} />
        <Text style={{ color: t.muted, fontSize: 12 }} numberOfLines={1}>
          {r.game_name} · {r.owned === r.total ? tr("completo") : tr("faltan {v} ({v2})", { v: r.total - r.owned, v2: money(r.missing_value, { compact: true }) })}
        </Text>
      </View>
    </Link>
  );
}

/**
 * Lista "Tus sets" en el portafolio, del más avanzado al menos.
 * `panel`: recuadro que llena su columna (junto al valor del portafolio) y se recorre por dentro con todos los sets.
 */
export function SetProgressList({ t, refreshKey, panel, portfolio = "all" }: {
  t: Theme; refreshKey: number; panel?: boolean; portfolio?: PortfolioKey;
}) {
  const [rows, setRows] = useState<Row[]>([]);
  const [all, setAll] = useState(false);

  useEffect(() => {
    api.portfolioSets(undefined, portfolio).then((r) => setRows(r.sets)).catch(() => setRows([]));
  }, [refreshKey, portfolio]);

  const title = { color: t.muted, fontSize: 12, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.5 } as const;
  const sorted = [...rows].sort((a, b) => b.owned / b.total - a.owned / a.total);

  if (panel) {
    return (
      <View style={{ flex: 1, minHeight: 280, backgroundColor: t.card, borderColor: t.borderStrong, borderWidth: 1, borderRadius: 18, padding: 14, gap: 10 }}>
        <View style={{ flexDirection: "row", alignItems: "baseline" }}>
          <Text style={[title, { color: t.accent, flex: 1 }]}>{tr("Tus sets")}</Text>
          {rows.length > 0 && <Text style={{ color: t.muted, fontSize: 12 }}>{trn(rows.length, "{n} set", "{n} sets")}</Text>}
        </View>
        {rows.length === 0 ? (
          <Text style={{ color: t.muted, fontSize: 13 }}>{tr("Cuando agregues cartas verás aquí cuánto llevas de cada set y cuánto te falta.")}</Text>
        ) : (
          // La lista no estira la fila: ocupa el alto del recuadro de al lado y se recorre por dentro.
          <View style={{ flex: 1 }}>
            <ScrollView style={StyleSheet.absoluteFill} contentContainerStyle={{ gap: 8, paddingRight: 4 }}>
              {sorted.map((r) => <SetRow key={r.set_id} t={t} r={r} />)}
            </ScrollView>
          </View>
        )}
      </View>
    );
  }

  if (!rows.length) return null;
  const shown = all ? sorted : sorted.slice(0, 4);
  return (
    <View style={{ gap: 8 }}>
      <Text style={title}>{tr("Tus sets")}</Text>
      {shown.map((r) => <SetRow key={r.set_id} t={t} r={r} />)}
      {rows.length > 4 && (
        <Text onPress={() => setAll((v) => !v)} style={{ color: t.accent, fontSize: 14 }}>
          {all ? tr("Ver menos") : tr("Ver los {length} sets", { length: rows.length })}
        </Text>
      )}
    </View>
  );
}
