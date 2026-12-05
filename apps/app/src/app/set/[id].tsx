// Página de un set: valor total, cambio semanal y buscador de cartas dentro del set con filtros.
import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { Stack, useLocalSearchParams } from "expo-router";
import { Image } from "expo-image";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { CardSearch } from "@/components/card-search";
import { LoadError } from "@/components/load-error";
import { SetSkeleton } from "@/components/skeleton";
import { SetProgressBox } from "@/components/set-progress";
import { api, pct, type SetInfo } from "@/lib/api";
import { useMoney } from "@/lib/currency";
import { useTheme, type Theme } from "@/theme";
import { usePageTitle } from "@/lib/page-title";
import { locale, tr, trn } from "@/lib/i18n";

export default function SetScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTheme();
  const [set, setSet] = useState<SetInfo | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  usePageTitle(set ? `${set.name} · ${set.game_name}` : null);

  useEffect(() => {
    setSet(null);
    setError(null);
    api.set(Number(id)).then(setSet).catch(setError);
  }, [id, attempt]);

  if (error) return <LoadError t={t} error={error} what="set" onRetry={() => setAttempt((n) => n + 1)} />;
  if (!set) return <SetSkeleton t={t} />;

  return (
    <>
      <Stack.Screen options={{ title: set.name }} />
      <CardSearch key={set.id} locked={{ game: set.game_id, set: set.id }} defaultKind={set.cards === 0 ? "all" : undefined} top={<SetHeader t={t} set={set} />} />
    </>
  );
}

function SetHeader({ t, set }: { t: Theme; set: SetInfo }) {
  const money = useMoney();
  // Portada de TCGplayer junto al nombre; si el set no tiene, solo va el texto.
  const [bannerFailed, setBannerFailed] = useState(false);
  const released = set.published_on
    ? new Date(set.published_on.slice(0, 10) + "T12:00:00Z").toLocaleDateString(locale(), { dateStyle: "medium", timeZone: "UTC" })
    : null;
  const box = { backgroundColor: t.card, borderColor: t.border, borderWidth: 1, borderRadius: 12, padding: 12, flexGrow: 1, flexBasis: 0, minWidth: 104, gap: 2 } as const;
  const label = { color: t.muted, fontSize: 12 } as const;
  const value = { color: t.text, fontFamily: t.display, fontSize: 16, fontWeight: "700" } as const;
  return (
    <View style={{ gap: 10 }}>
      <Breadcrumbs t={t} items={[
        { label: tr("Inicio"), href: "/" },
        { label: set.game_name, href: `/buscar?game=${set.game_id}` },
        { label: set.name },
      ]} />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        {set.banner_url && !bannerFailed && (
          <Image
            source={set.banner_url}
            style={{ width: 120, aspectRatio: 3 / 2, borderRadius: 8, backgroundColor: t.raised }}
            contentFit="cover"
            onError={() => setBannerFailed(true)}
          />
        )}
        <View style={{ gap: 2, flex: 1, minWidth: 0 }}>
          <Text style={{ color: t.text, fontFamily: t.display, fontSize: 24, fontWeight: "700" }}>{set.name}</Text>
          <Text style={{ color: t.muted, fontSize: 14 }}>
            {set.game_name}{set.code ? ` · ${set.code}` : ""}{released ? ` · ${released}` : ""}
          </Text>
        </View>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <View style={box}>
          <Text style={label}>{tr("Valor (1 de cada carta)")}</Text>
          <Text style={value}>{set.value != null ? money(set.value, { compact: true }) : set.cards === 0 ? tr("Aún sin cartas") : tr("Sin precio")}</Text>
        </View>
        <View style={box}>
          <Text style={label}>{tr("Cambio en la semana")}</Text>
          <Text style={[value, { color: set.change_pct == null ? t.muted : set.change_pct >= 0 ? t.up : t.down }]}>
            {pct(set.change_pct) ?? "—"}
          </Text>
        </View>
        <View style={box}>
          <Text style={label}>{tr("En el set")}</Text>
          <Text style={value}>
            {trn(set.cards, "{n} carta", "{n} cartas")}
            {set.products > set.cards ? tr(" · {v} sellado", { v: set.products - set.cards }) : ""}
          </Text>
        </View>
      </View>
      <SetProgressBox t={t} setId={set.id} />
    </View>
  );
}
