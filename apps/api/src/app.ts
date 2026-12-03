import Fastify from "fastify";
import cors from "@fastify/cors";
import { AuthError, login, logout, register, userFromHeader, type User } from "./auth.js";
import { recordView } from "./analytics.js";
import { matchLines } from "./batch.js";
import { createAlert, deleteAlert, listAlerts, markAlertsSeen } from "./alerts.js";
import { getEbay } from "./ebay.js";
import { getExplore } from "./explore.js";
import { addItems, getPortfolio, getPortfolioHistory, getSetProgress, removeItem, setQuantity } from "./portfolio.js";
import { SORTS, getCard, getFilters, getSet, lastSync, listGames, searchProducts, searchSets, type Sort } from "./queries.js";

type SearchQuery = {
  q?: string; game?: string; set?: string; rarity?: string; variant?: string; cards?: string;
  min?: string; max?: string; sort?: string; limit?: string; offset?: string; sealed?: string;
};

const num = (v?: string) => (v !== undefined && v !== "" && Number.isFinite(Number(v)) ? Number(v) : undefined);
const text = (v?: string) => (v && v.trim() ? v.trim().slice(0, 100) : undefined);

// Todas las consultas de usuarios leen solo nuestra BD; nunca se llama a fuentes externas aquí.
export async function buildApp() {
  const app = Fastify({ logger: process.env.NODE_ENV !== "test" });
  await app.register(cors, { origin: process.env.CORS_ORIGIN?.split(",") ?? true });

  app.get("/health", async () => ({ ok: true }));

  // Analítica anónima: la app avisa qué tipo de página se abrió. Si falla, no afecta nada.
  app.post<{ Body: { path?: unknown } }>("/events/view", async (req, reply) => {
    await recordView(req.body?.path).catch(() => {});
    return reply.code(204).send();
  });

  // Los precios cambian una vez por semana: las consultas públicas se guardan 10 min en el CDN de Vercel
  // y se sirven viejas mientras se refrescan. Lo de la sesión (portafolio, alertas, cuenta) nunca.
  const PUBLIC = /^\/(search|cards\/\d+$|sets|filters|games)/;
  app.addHook("onSend", async (req, reply, payload) => {
    const path = req.url.split("?")[0].replace(/^\/api/, "");
    if (req.method === "GET" && reply.statusCode === 200 && !reply.hasHeader("cache-control") && PUBLIC.test(path)) {
      reply.header("cache-control", "public, s-maxage=600, stale-while-revalidate=86400");
    }
    return payload;
  });

  // Errores esperados (datos inválidos, sin sesión) salen con su código y un mensaje en español.
  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof AuthError) return reply.code(err.status).send({ error: err.message });
    const status = (err as { statusCode?: number }).statusCode;
    if (status && status < 500) return reply.code(status).send({ error: (err as Error).message });
    app.log.error(err);
    return reply.code(500).send({ error: "Error del servidor" });
  });

  // Nada de lo que depende de la sesión se guarda en el CDN.
  const requireUser = async (req: { headers: { authorization?: string } }, reply: { header: (k: string, v: string) => unknown }): Promise<User> => {
    reply.header("cache-control", "no-store");
    const user = await userFromHeader(req.headers.authorization);
    if (!user) throw new AuthError(401, "Inicia sesión para continuar.");
    return user;
  };

  app.post<{ Body: { email?: string; password?: string; name?: string } }>("/auth/register", async (req, reply) => {
    reply.header("cache-control", "no-store");
    return reply.code(201).send(await register(req.body ?? {}));
  });

  app.post<{ Body: { email?: string; password?: string } }>("/auth/login", async (req, reply) => {
    reply.header("cache-control", "no-store");
    return login(req.body ?? {});
  });

  app.post("/auth/logout", async (req, reply) => {
    reply.header("cache-control", "no-store");
    await logout(req.headers.authorization);
    return { ok: true };
  });

  app.get("/me", async (req, reply) => ({ user: await requireUser(req, reply) }));

  app.get("/portfolio", async (req, reply) => getPortfolio((await requireUser(req, reply)).id));
  app.post<{ Body: { lines?: unknown; game?: unknown } }>("/portfolio/match", async (req, reply) => {
    await requireUser(req, reply);
    const game = Number(req.body?.game);
    return matchLines(req.body?.lines, Number.isInteger(game) && game > 0 ? game : undefined);
  });
  app.get("/alerts", async (req, reply) => listAlerts((await requireUser(req, reply)).id));
  app.post<{ Body: Record<string, unknown> }>("/alerts", async (req, reply) => {
    const user = await requireUser(req, reply);
    return reply.code(201).send(await createAlert(user.id, req.body ?? {}));
  });
  app.delete<{ Params: { id: string } }>("/alerts/:id", async (req, reply) => {
    const user = await requireUser(req, reply);
    await deleteAlert(user.id, Number(req.params.id));
    return { ok: true };
  });
  app.post("/alerts/seen", async (req, reply) => {
    await markAlertsSeen((await requireUser(req, reply)).id);
    return { ok: true };
  });
  app.get<{ Querystring: { set?: string } }>("/portfolio/sets", async (req, reply) => {
    const user = await requireUser(req, reply);
    const set = Number(req.query.set);
    return getSetProgress(user.id, Number.isInteger(set) && set > 0 ? set : undefined);
  });
  app.get<{ Querystring: { weeks?: string } }>("/portfolio/history", async (req, reply) =>
    getPortfolioHistory((await requireUser(req, reply)).id, Number(req.query.weeks ?? 26)),
  );

  app.post<{ Body: { items?: unknown } }>("/portfolio/items", async (req, reply) => {
    const user = await requireUser(req, reply);
    return addItems(user.id, req.body?.items);
  });

  app.patch<{ Params: { id: string }; Body: { quantity?: unknown } }>("/portfolio/items/:id", async (req, reply) => {
    const user = await requireUser(req, reply);
    await setQuantity(user.id, Number(req.params.id), req.body?.quantity);
    return { ok: true };
  });

  app.delete<{ Params: { id: string } }>("/portfolio/items/:id", async (req, reply) => {
    const user = await requireUser(req, reply);
    await removeItem(user.id, Number(req.params.id));
    return { ok: true };
  });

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
      sealedOnly: qs.sealed === "1",
      minPrice: num(qs.min),
      maxPrice: num(qs.max),
      sort,
      limit: num(qs.limit),
      offset: num(qs.offset),
    });
    return { results };
  });

  // Últimas ventas en eBay (de nuestra BD). Si aún no las tenemos, la carta queda pedida para el trabajo programado.
  app.get<{ Params: { id: string } }>("/cards/:id/ebay", async (req, reply) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return reply.code(400).send({ error: "id inválido" });
    const data = await getEbay(id);
    if (!data) return reply.code(404).send({ error: "No encontrada" });
    reply.header("cache-control", "public, max-age=300");
    return data;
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
