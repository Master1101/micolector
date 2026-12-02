import Fastify from "fastify";
import cors from "@fastify/cors";
import { getExplore } from "./explore.js";
import { SORTS, getCard, getFilters, getSet, lastSync, listGames, searchProducts, searchSets, type Sort } from "./queries.js";

type SearchQuery = {
  q?: string; game?: string; set?: string; rarity?: string; variant?: string; cards?: string;
  min?: string; max?: string; sort?: string; limit?: string; offset?: string;
};

const num = (v?: string) => (v !== undefined && v !== "" && Number.isFinite(Number(v)) ? Number(v) : undefined);
const text = (v?: string) => (v && v.trim() ? v.trim().slice(0, 100) : undefined);

// Todas las consultas de usuarios leen solo nuestra BD; nunca se llama a fuentes externas aquí.
export async function buildApp() {
  const app = Fastify({ logger: process.env.NODE_ENV !== "test" });
  await app.register(cors, { origin: process.env.CORS_ORIGIN?.split(",") ?? true });

  app.get("/health", async () => ({ ok: true }));

  app.get("/games", async () => ({ games: await listGames() }));

  app.get<{ Querystring: { game?: string; set?: string } }>("/filters", async (req, reply) => {
    const game = num(req.query.game);
    if (!game) return reply.code(400).send({ error: "falta game" });
    return getFilters(game, num(req.query.set));
  });

  // Búsqueda de sets por nombre o código (para sugerirlos arriba de los resultados de cartas).
  app.get<{ Querystring: { q?: string; game?: string } }>("/sets", async (req) => {
    const q = text(req.query.q);
    return { sets: q && q.length >= 2 ? await searchSets(q, num(req.query.game)) : [] };
  });

  app.get<{ Params: { id: string } }>("/sets/:id", async (req, reply) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return reply.code(400).send({ error: "id inválido" });
    const set = await getSet(id);
    if (!set) return reply.code(404).send({ error: "no encontrado" });
    return set;
  });

  // Sin texto se puede explorar con filtros y orden (p. ej. las cartas que más subieron en Pokémon).
  app.get<{ Querystring: SearchQuery }>("/search", async (req, reply) => {
    const qs = req.query;
    const q = (qs.q ?? "").trim();
    const sort = qs.sort as Sort | undefined;
    if (sort && !SORTS.includes(sort)) return reply.code(400).send({ error: "orden inválido", sorts: SORTS });
    const results = await searchProducts({
      q: q.length >= 2 ? q : undefined,
      game: num(qs.game),
      set: num(qs.set),
      rarity: text(qs.rarity),
      variant: text(qs.variant),
      cardsOnly: qs.cards === "1",
      minPrice: num(qs.min),
      maxPrice: num(qs.max),
      sort,
      limit: num(qs.limit),
      offset: num(qs.offset),
    });
    return { results };
  });

  app.get<{ Params: { id: string } }>("/cards/:id", async (req, reply) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return reply.code(400).send({ error: "id inválido" });
    const card = await getCard(id);
    if (!card) return reply.code(404).send({ error: "no encontrada" });
    return card;
  });

  // Los datos cambian una vez por semana: el CDN de Vercel lo guarda 1 hora.
  app.get<{ Querystring: { game?: string } }>("/explore", async (req, reply) => {
    reply.header("cache-control", "public, s-maxage=3600, stale-while-revalidate=86400");
    return getExplore(num(req.query.game));
  });

  app.get("/fx", async (_req, reply) => {
    reply.header("cache-control", "public, s-maxage=3600, stale-while-revalidate=86400");
    const { rows } = await (await import("./db.js")).pool.query("select currency, rate, updated_at from fx_rates");
    return { rates: Object.fromEntries(rows.map((r) => [r.currency, Number(r.rate)])) };
  });

  app.get("/sync/status", async () => ({ last: await lastSync() }));

  return app;
}
