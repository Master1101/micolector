// Avance de colección por set: "Tienes X de Y" con barra, en la página del set y en el portafolio.
import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { Link } from "expo-router";
import { api, type SetProgress } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useMoney } from "@/lib/currency";
import type { Theme } from "@/theme";

type Row = SetProgress["sets"][number];

function Bar({ t, owned, total }: { t: Theme; owned: number; total: number }) {
  const ratio = total > 0 ? Math.min(1, owned / total) : 0;
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: total, now: owned }}
      style={{ height: 8, borderRadius: 4, backgroundColor: t.border, overflow: "hidden" }}
    >
      <View style={{ width: `${ratio * 100}%`, height: "100%", backgroundColor: t.accent }} />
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
        Tienes {row.owned} de {row.total} cartas ({Math.round((row.owned / row.total) * 100)}%)
      </Text>
      <Bar t={t} owned={row.owned} total={row.total} />
      <Text style={{ color: t.muted, fontSize: 13 }}>
        {missing === 0 ? "¡Set completo!" : `Te faltan ${missing}; completarlo costaría unos ${money(row.missing_value)}.`}
      </Text>
    </View>
  );
}

/** Lista "Tus sets" en el portafolio, del más avanzado al menos. */
export function SetProgressList({ t, refreshKey }: { t: Theme; refreshKey: number }) {
  const money = useMoney();
  const [rows, setRows] = useState<Row[]>([]);
  const [all, setAll] = useState(false);

  useEffect(() => {
    api.portfolioSets().then((r) => setRows(r.sets)).catch(() => setRows([]));
  }, [refreshKey]);

  if (!rows.length) return null;
  const sorted = [...rows].sort((a, b) => b.owned / b.total - a.owned / a.total);
  const shown = all ? sorted : sorted.slice(0, 4);
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ color: t.muted, fontSize: 12, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.5 }}>Tus sets</Text>
      {shown.map((r) => (
        <Link key={r.set_id} href={`/set/${r.set_id}`} style={{ textDecorationLine: "none" }}>
          <View style={{ backgroundColor: t.card, borderColor: t.border, borderWidth: 1, borderRadius: 12, padding: 10, gap: 5, width: "100%" }}>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Text style={{ color: t.text, fontWeight: "600", flex: 1 }} numberOfLines={1}>{r.set_name}</Text>
              <Text style={{ color: t.text, fontWeight: "700" }}>{r.owned}/{r.total}</Text>
            </View>
            <Bar t={t} owned={r.owned} total={r.total} />
            <Text style={{ color: t.muted, fontSize: 12 }} numberOfLines={1}>
              {r.game_name} · {r.owned === r.total ? "completo" : `faltan ${r.total - r.owned} (${money(r.missing_value, { compact: true })})`}
            </Text>
          </View>
        </Link>
      ))}
      {rows.length > 4 && (
        <Text onPress={() => setAll((v) => !v)} style={{ color: t.accent, fontSize: 14 }}>
          {all ? "Ver menos" : `Ver los ${rows.length} sets`}
        </Text>
      )}
    </View>
  );
}
