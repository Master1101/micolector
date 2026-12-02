import Fastify from "fastify";
import cors from "@fastify/cors";
import { getCard, lastSync, listGames, searchProducts } from "./queries.ts";

// Todas las consultas de usuarios leen solo nuestra BD; nunca se llama a fuentes externas aquí.
export async function buildApp() {
  const app = Fastify({ logger: process.env.NODE_ENV !== "test" });
  await app.register(cors, { origin: process.env.CORS_ORIGIN?.split(",") ?? true });

  app.get("/health", async () => ({ ok: true }));

  app.get("/games", async () => ({ games: await listGames() }));

  app.get<{ Querystring: { q?: string; game?: string; cards?: string; limit?: string; offset?: string } }>(
    "/search",
    async (req) => {
      const q = (req.query.q ?? "").trim();
      if (q.length < 2) return { results: [] };
      const num = (v?: string) => (v && Number.isFinite(Number(v)) ? Number(v) : undefined);
      const results = await searchProducts({
        q,
        game: num(req.query.game),
        cardsOnly: req.query.cards === "1",
        limit: num(req.query.limit),
        offset: num(req.query.offset),
      });
      return { results };
    },
  );

  app.get<{ Params: { id: string } }>("/cards/:id", async (req, reply) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return reply.code(400).send({ error: "id inválido" });
    const card = await getCard(id);
    if (!card) return reply.code(404).send({ error: "no encontrada" });
    return card;
  });

  app.get("/sync/status", async () => ({ last: await lastSync() }));

  return app;
}
