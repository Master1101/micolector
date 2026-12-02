import { useLocalSearchParams } from "expo-router";
import { CardSearch } from "@/components/card-search";

export default function SearchScreen() {
  // La búsqueda rápida del menú y las migas llegan con ?q= o ?game=; cada cambio reinicia el buscador.
  const { q, game } = useLocalSearchParams<{ q?: string; game?: string }>();
  return <CardSearch key={`${q ?? ""}|${game ?? ""}`} initialQ={q} initialGame={game ? Number(game) : undefined} />;
}
