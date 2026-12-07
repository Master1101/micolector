// "Precios de Pokémon" (/precios/pokemon): el buscador abierto en un juego, con su propio link para Google.
// La API arma el HTML inicial de esta página (título, descripción y lista de cartas y sets: apps/api/src/seo.ts).
import { useEffect, useState } from "react";
import { useLocalSearchParams } from "expo-router";
import { CardSearch } from "@/components/card-search";
import { gameLabel } from "@/components/browse-sets";
import { ListSkeleton } from "@/components/skeleton";
import { api, type Game } from "@/lib/api";
import { gameSlug } from "@/lib/slug";
import { usePageTitle } from "@/lib/page-title";
import { useTheme } from "@/theme";
import { tr } from "@/lib/i18n";
import NotFound from "../+not-found";

export default function GamePricesScreen() {
  const { game: slug } = useLocalSearchParams<{ game: string }>();
  const t = useTheme();
  const [games, setGames] = useState<Game[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    api.games().then(setGames).catch(setError);
  }, []);
  const game = games?.find((g) => gameSlug(g.name) === slug);
  usePageTitle(game ? tr("Precios de cartas {g}", { g: (({ text, jp }) => (jp ? `${text} (JP)` : text))(gameLabel(game.name)) }) : null);

  // Sin la lista de juegos, el buscador normal (enseña su propio aviso y deja reintentar).
  if (error) return <CardSearch />;
  if (!games) return <ListSkeleton t={t} rows={6} />;
  if (!game) return <NotFound />;
  // Abre en las cartas del juego (de la más cara a la más barata); los sets quedan a un toque.
  return <CardSearch key={game.id} initialGame={game.id} initialMode="cards" />;
}
