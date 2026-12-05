import { useLocalSearchParams } from "expo-router";
import { CardSearch } from "@/components/card-search";
import { usePageTitle } from "@/lib/page-title";
import { tr } from "@/lib/i18n";

export default function SearchScreen() {
  usePageTitle(tr("Buscar cartas y sets"));
  // La búsqueda rápida del menú y las migas llegan con ?q= o ?game=; cada cambio reinicia el buscador.
  const { q, game } = useLocalSearchParams<{ q?: string; game?: string }>();
  return <CardSearch key={`${q ?? ""}|${game ?? ""}`} initialQ={q} initialGame={game ? Number(game) : undefined} />;
}
