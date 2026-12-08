import Fastify, { type FastifyReply } from "fastify";
import { scanMatch } from "./scan.js";
import cors from "@fastify/cors";
import {
  AuthError, changePassword, deleteAccount, login, logout, logoutOthers, register, requestPasswordReset, resetPassword, updateProfile, userFromHeader, type User,
} from "./auth.js";
import { createSupportMessage } from "./support.js";
import { recordView } from "./analytics.js";
import { emailErrorDigest, recordError } from "./errors.js";
import { cardMeta, gameMeta, gamesWithSlugs, pageTemplate, renderPage, setMeta, sitemapIndex, sitemapPart, type PageMeta } from "./seo.js";
import { matchLines } from "./batch.js";
import { createAlert, deleteAlert, emailTriggeredAlerts, listAlerts, markAlertsSeen } from "./alerts.js";
import { pushDevices, pushTriggeredAlerts, sendTestPush, subscribe, unsubscribe, vapidKeys } from "./push.js";
import { emailEnabled } from "./email.js";
import { pool } from "./db.js";
import { ebayQuery, getEbay, getGraded, type Grade, type Lang, saleFromParts } from "./ebay.js";
import { filterSales, mxnRate, pickQueue, pickUnifiedQueue, saveResult } from "./sync/ebay-queue.js";
import { timingSafeEqual } from "node:crypto";
import { allowedOrigin, check, clientIp, failed, limit } from "./security.js";
import { pcCardQueue, pcQueue, saveCardResult, saveSetResult, saveSets } from "./pricecharting.js";
import { waitlist } from "./espera.js";
import { getExplore, getIndexHistory } from "./explore.js";
import { cached } from "./cache.js";
import { canUsePeriod, periodOf } from "./plans.js";
import {
  addItems, createPortfolio, getCardHoldings, deletePortfolio, getPortfolio, getPortfolioHistory, getSetProgress, listPortfolios, moveItems,
  removeItem, removeItems, renamePortfolio, resolvePortfolio, setQuantity,
} from "./portfolio.js";
import { SORTS, getCard, getFilters, getSet, lastSync, listGameSets, listGames, searchProducts, searchSets, type Sort } from "./queries.js";
import { getPricingDecision } from "./pricing.js";

/** Hosts de fotos que pasan por /img. */
// tcgplayer-cdn: el escáner compara la foto con la imagen de cada candidato y necesita leer sus pixeles.
const PROXY_HOSTS = new Set(["www.unionarena-tcg.com", "www.onepiece-cardgame.com", "www.gundam-gcg.com", "tcgplayer-cdn.tcgplayer.com"]);

type SearchQuery = {
  q?: string; game?: string; set?: string; rarity?: string; variant?: string; cards?: string;
  min?: string; max?: string; sort?: string; limit?: string; offset?: string; sealed?: string;
};

const num = (v?: string) => (v !== undefined && v !== "" && Number.isFinite(Number(v)) ? Number(v) : undefined);
const text = (v?: string) => (v && v.trim() ? v.trim().slice(0, 100) : undefined);

/** La carta de la fila de eBay con su nombre, set y búsqueda (para guardar lo que llega del navegador). */
async function pickOne(productId: number, lang: Lang, grade: Grade) {
  const { rows } = await pool.query(
    `select p.name, p.number, s.name as set_name from ebay_sales e join products p on p.id = e.product_id join sets s on s.id = p.set_id
     where e.product_id = $1 and e.lang = $2 and e.grade = $3`,
    [productId, lang, grade],
  );
  return rows.map((r) => ({ product_id: productId, lang, grade, name: r.name as string, number: r.number as string | null, set_name: r.set_name as string, query: ebayQuery(r.name, r.number, r.set_name, lang, grade) }));
}

// Todas las consultas de usuarios leen solo nuestra BD; nunca se llama a fuentes externas aquí.
export async function buildApp(opts: { logger?: boolean } = {}) {
  // En Cloudflare los registros los guarda la plataforma (y pino no corre ahí).
  const logger = opts.logger ?? (process.env.NODE_ENV !== "test" && !process.env.CLOUDFLARE);
  const app = Fastify({ logger, bodyLimit: 1024 * 1024 });
  // Solo nuestros orígenes pueden leer respuestas desde otro dominio (ver allowedOrigin).
  await app.register(cors, { origin: (origin, cb) => cb(null, allowedOrigin(origin)) });

  // Que el navegador no adivine tipos (las demás cabeceras de seguridad las pone Vercel: scripts/security-headers.mjs).
  app.addHook("onSend", async (_req, reply, payload) => {
    reply.header("x-content-type-options", "nosniff");
    // Google puede leer la API (la necesita para pintar las páginas), pero el JSON no debe salir en búsquedas.
    if (/json/.test(String(reply.getHeader("content-type") ?? ""))) reply.header("x-robots-tag", "noindex");
    return payload;
  });

  app.get("/health", async () => ({ ok: true }));

  // SEO: HTML inicial de cada carta, set y juego con su título, foto y resumen (Vercel manda /card/…, /set/… y
  // /precios/… aquí). El link correcto lleva el nombre (/card/123-charizard-ex-obsidian-flames): con otro texto o sin
  // él, se redirige con 301. Si no existe, se entrega la app tal cual y ella muestra su propio "no encontrado".
  const SEO_CACHE = "public, s-maxage=86400, stale-while-revalidate=604800";
  const sendPage = (reply: FastifyReply, meta: PageMeta | null) =>
    reply.header("cache-control", SEO_CACHE).type("text/html; charset=utf-8").send(meta ? renderPage(pageTemplate(), meta) : pageTemplate());
  for (const kind of ["card", "set"] as const) {
    app.get<{ Params: { id: string } }>(`/seo/${kind}/:id`, async (req, reply) => {
      const raw = req.params.id;
      const id = /^\d+(-[a-z0-9-]*)?$/.test(raw) ? parseInt(raw, 10) : NaN;
      const meta = Number.isSafeInteger(id) && id > 0 ? await (kind === "card" ? cardMeta(id) : setMeta(id)) : null;
      if (meta && meta.path !== `/${kind}/${raw}`) return reply.header("cache-control", SEO_CACHE).redirect(meta.path, 301);
      return sendPage(reply, meta);
    });
  }
  // Ya armada en api_cache (en Cloudflare cada visita tiene 10 ms de CPU); solo juegos que existen.
  app.get<{ Params: { slug: string } }>("/seo/precios/:slug", async (req, reply) => {
    const slug = req.params.slug;
    const known = (await cached("seo:juegos", gamesWithSlugs)).some((g) => g.slug === slug);
    return sendPage(reply, known ? await cached(`seo:precios:${slug}`, () => gameMeta(slug)) : null);
  });
  const sendXml = (reply: FastifyReply, body: string | null) =>
    body === null ? reply.code(404).send({ error: "no existe" })
      : reply.header("cache-control", SEO_CACHE).type("application/xml; charset=utf-8").send(body);
  // Los mapas del sitio se guardan ya armados (api_cache): armar el de cartas gasta mucho CPU y en Cloudflare
  // cada visita tiene 10 ms. Solo nombres válidos, para que nadie llene la tabla con nombres inventados.
  app.get("/sitemap.xml", async (_req, reply) => sendXml(reply, await cached("sitemap", sitemapIndex)));
  app.get<{ Params: { part: string } }>("/sitemap-:part", async (req, reply) => {
    const part = req.params.part.replace(/\.xml$/, "");
    if (!/\.xml$/.test(req.params.part) || !/^(paginas|sets|cartas-\d{1,4})$/.test(part)) return sendXml(reply, null);
    return sendXml(reply, await cached(`sitemap:${part}`, () => sitemapPart(part)));
  });

  // Analítica anónima: la app avisa qué tipo de página se abrió. Si falla, no afecta nada.
  app.post<{ Body: { path?: unknown; ref?: unknown; nuevo?: unknown; cuenta?: unknown; lang?: unknown } }>("/events/view", async (req, reply) => {
    try { await limit(`view|${clientIp(req)}`, 300, 60); } catch { return reply.code(204).send(); }
    const b = req.body ?? {};
    const country = process.env.VERCEL || process.env.CLOUDFLARE ? String(req.headers["x-vercel-ip-country"] ?? "") : null;
    await recordView({
      path: b.path, ref: b.ref, nuevo: b.nuevo, cuenta: b.cuenta, lang: b.lang,
      ip: clientIp(req), ua: String(req.headers["user-agent"] ?? ""), country,
    }).catch(() => {});
    return reply.code(204).send();
  });

  // Errores de la web (pantallas que truenan, promesas sin atrapar). Pocos por minuto, para que nadie llene la tabla.
  let errMinute = 0, errHits = 0;
  app.post<{ Body: { message?: unknown; stack?: unknown; path?: unknown } }>("/events/error", async (req, reply) => {
    const minute = Math.floor(Date.now() / 60000);
    if (minute !== errMinute) { errMinute = minute; errHits = 0; }
    const hits = ++errHits;
    try { await limit(`err|${clientIp(req)}`, 20, 60); } catch { return reply.code(204).send(); }
    if (hits <= 60) await recordError("web", req.body?.message, req.body?.stack, req.body?.path).catch(() => {});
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
  app.setErrorHandler(async (err, _req, reply) => {
    if (err instanceof AuthError) return reply.code(err.status).send({ error: err.message });
    const status = (err as { statusCode?: number }).statusCode;
    if (status && status < 500) return reply.code(status).send({ error: (err as Error).message });
    app.log.error(err);
    await recordError("api", (err as Error).message, (err as Error).stack, `${_req.method} ${_req.routeOptions?.url ?? _req.url}`).catch(() => {});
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
    await limit(`register|${clientIp(req)}`, 20, 3600);
    return reply.code(201).send(await register(req.body ?? {}));
  });

  app.post<{ Body: { email?: string; password?: string } }>("/auth/login", async (req, reply) => {
    reply.header("cache-control", "no-store");
    // Contra adivinar contraseñas: 10 fallos por correo y 50 intentos por IP cada 15 minutos.
    const ip = clientIp(req);
    const who = `login-fail|${String(req.body?.email ?? "").trim().toLowerCase().slice(0, 200)}`;
    await limit(`login|${ip}`, 50, 900);
    await check(who, 10, 900);
    try {
      return await login(req.body ?? {});
    } catch (e) {
      if (e instanceof AuthError && e.status === 401) await failed(who, 900);
      throw e;
    }
  });

  app.post("/auth/logout", async (req, reply) => {
    reply.header("cache-control", "no-store");
    await logout(req.headers.authorization);
    return { ok: true };
  });

  // "Olvidé mi contraseña": manda el link por correo.
  app.post<{ Body: { email?: unknown } }>("/auth/forgot", async (req, reply) => {
    reply.header("cache-control", "no-store");
    await limit(`forgot|${clientIp(req)}`, 10, 3600);
    return requestPasswordReset(req.body ?? {});
  });

  // Restablecer contraseña con el link (token de un solo uso).
  app.post<{ Body: { token?: unknown; password?: unknown } }>("/auth/reset", async (req, reply) => {
    reply.header("cache-control", "no-store");
    await limit(`reset|${clientIp(req)}`, 20, 3600);
    return resetPassword(req.body ?? {});
  });

  app.get("/me", async (req, reply) => ({ user: await requireUser(req, reply) }));

  // Mi cuenta: nombre, contraseña, cerrar otras sesiones y borrar la cuenta (derechos ARCO).
  app.patch<{ Body: { name?: unknown } }>("/me", async (req, reply) => updateProfile((await requireUser(req, reply)).id, req.body ?? {}));
  app.post<{ Body: { current?: unknown; next?: unknown } }>("/me/password", async (req, reply) => {
    const user = await requireUser(req, reply);
    await limit(`me-pass|${user.id}`, 10, 900);
    return changePassword(user.id, req.body ?? {}, req.headers.authorization);
  });
  app.post("/me/logout-others", async (req, reply) => logoutOthers((await requireUser(req, reply)).id, req.headers.authorization));
  app.post<{ Body: { password?: unknown } }>("/me/delete", async (req, reply) => {
    const user = await requireUser(req, reply);
    await limit(`me-pass|${user.id}`, 10, 900);
    return deleteAccount(user.id, req.body ?? {});
  });

  // Ayuda: el formulario de contacto guarda el mensaje (con o sin sesión).
  app.post<{ Body: Record<string, unknown> }>("/support", async (req, reply) => {
    reply.header("cache-control", "no-store");
    await limit(`support|${clientIp(req)}`, 10, 3600);
    const user = await userFromHeader(req.headers.authorization);
    return reply.code(201).send(await createSupportMessage(req.body ?? {}, user));
  });

  // ?p=<id> un portafolio, ?p=all o nada = todos juntos.
  app.get<{ Querystring: { p?: string } }>("/portfolio", async (req, reply) => {
    const user = await requireUser(req, reply);
    return getPortfolio(user.id, await resolvePortfolio(user.id, req.query.p));
  });
  // La ficha pregunta si ya tienes esta carta (cuántas, en qué portafolio y variante).
  app.get<{ Params: { id: string } }>("/portfolio/card/:id", async (req, reply) => {
    const user = await requireUser(req, reply);
    reply.header("cache-control", "no-store");
    return getCardHoldings(user.id, Number(req.params.id));
  });
  app.get("/portfolios", async (req, reply) => listPortfolios((await requireUser(req, reply)).id));
  app.post<{ Body: { name?: unknown } }>("/portfolios", async (req, reply) => {
    const user = await requireUser(req, reply);
    return reply.code(201).send(await createPortfolio(user.id, req.body?.name));
  });
  app.patch<{ Params: { id: string }; Body: { name?: unknown } }>("/portfolios/:id", async (req, reply) => {
    const user = await requireUser(req, reply);
    await renamePortfolio(user.id, Number(req.params.id), req.body?.name);
    return { ok: true };
  });
  app.delete<{ Params: { id: string }; Querystring: { move_to?: string } }>("/portfolios/:id", async (req, reply) => {
    const user = await requireUser(req, reply);
    await deletePortfolio(user.id, Number(req.params.id), req.query.move_to);
    return { ok: true };
  });
  app.post<{ Body: { lines?: unknown; game?: unknown } }>("/portfolio/match", async (req, reply) => {
    const user = await requireUser(req, reply);
    await limit(`match|${user.id}`, 60, 600);
    const game = Number(req.body?.game);
    return matchLines(req.body?.lines, Number.isInteger(game) && game > 0 ? game : undefined);
  });
  // Escáner: el dispositivo lee el texto de la foto y aquí se buscan los nombres y códigos (sin cuenta).
  app.post<{ Body: { lines?: unknown; codes?: unknown; weak?: unknown; game?: unknown } }>("/scan/match", async (req, reply) => {
    const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
    const lines = strs(req.body?.lines), codes = strs(req.body?.codes), weak = strs(req.body?.weak);
    if (lines.length > 80 || codes.length > 40 || weak.length > 30) return reply.code(400).send({ error: "Demasiadas líneas." });
    if ([...lines, ...codes, ...weak].some((l) => l.length > 300)) return reply.code(400).send({ error: "Demasiadas líneas." });
    await limit(`scan|${clientIp(req)}`, 120, 600);
    const game = Number(req.body?.game);
    reply.header("cache-control", "no-store");
    return scanMatch({ lines, codes, weak, game: Number.isInteger(game) && game > 0 ? game : undefined });
  });
  // Cron diario de Vercel: avisa por correo las alertas cumplidas. Cada alerta se avisa una sola vez,
  // así que llamarla de más no hace daño; con CRON_SECRET puesto en Vercel solo la acepta del cron.
  app.get("/cron/avisos", async (req, reply) => {
    reply.header("cache-control", "no-store");
    // Con CRON_SECRET (recomendado) solo pasa el cron de Vercel. Sin él, solo una vez cada 12 h, para que nadie
    // pueda mandar el correo de errores una y otra vez.
    const secret = process.env.CRON_SECRET;
    if (secret) {
      const given = Buffer.from(req.headers.authorization ?? "");
      const expected = Buffer.from(`Bearer ${secret}`);
      if (given.length !== expected.length || !timingSafeEqual(given, expected)) return reply.code(401).send({ error: "No autorizado." });
    } else if (process.env.NODE_ENV !== "test") {
      try { await limit("cron-avisos", 1, 12 * 3600); } catch { return reply.code(429).send({ error: "Ya corrió hace poco." }); }
    }
    // Primero los avisos push (no necesitan nada configurado), luego los correos si hay Resend.
    const push = await pushTriggeredAlerts().catch((e) => ({ error: (e as Error).message }));
    if (!emailEnabled()) return { sent: 0, pending: 0, email: false, push };
    const errors = await emailErrorDigest().catch(() => 0);
    return { ...(await emailTriggeredAlerts()), errors, push };
  });

  // Notificaciones push del navegador para las alertas.
  app.get("/push/key", async (_req, reply) => {
    reply.header("cache-control", "public, max-age=3600");
    return { key: (await vapidKeys()).publicKey };
  });
  app.get("/push", async (req, reply) => pushDevices((await requireUser(req, reply)).id));
  app.post<{ Body: Record<string, unknown> }>("/push/subscribe", async (req, reply) => {
    const user = await requireUser(req, reply);
    await limit(`push-sub|${user.id}`, 30, 3600);
    return subscribe(user.id, req.body ?? {}, req.headers["user-agent"]);
  });
  // Sin sesión: al cerrar sesión el dispositivo deja de recibir avisos. La dirección del dispositivo es secreta.
  app.post<{ Body: { endpoint?: unknown } }>("/push/unsubscribe", async (req) => {
    await limit(`push-unsub|${clientIp(req)}`, 60, 3600);
    return unsubscribe(req.body?.endpoint);
  });
  app.post("/push/test", async (req, reply) => {
    const user = await requireUser(req, reply);
    await limit(`push-test|${user.id}`, 5, 600);
    return sendTestPush(user.id);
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
  app.get<{ Querystring: { set?: string; p?: string } }>("/portfolio/sets", async (req, reply) => {
    const user = await requireUser(req, reply);
    const set = Number(req.query.set);
    return getSetProgress(user.id, Number.isInteger(set) && set > 0 ? set : undefined, await resolvePortfolio(user.id, req.query.p));
  });
  app.get<{ Querystring: { weeks?: string; p?: string } }>("/portfolio/history", async (req, reply) => {
    const user = await requireUser(req, reply);
    return getPortfolioHistory(user.id, Number(req.query.weeks ?? 26), await resolvePortfolio(user.id, req.query.p));
  });

  app.post<{ Body: { items?: unknown; portfolio_id?: unknown } }>("/portfolio/items", async (req, reply) => {
    const user = await requireUser(req, reply);
    return addItems(user.id, req.body?.items, req.body?.portfolio_id);
  });

  // Mover o copiar varias entradas a otro portafolio, o borrarlas de una vez.
  app.post<{ Body: { ids?: unknown; portfolio_id?: unknown; copy?: unknown } }>("/portfolio/items/move", async (req, reply) => {
    const user = await requireUser(req, reply);
    return moveItems(user.id, req.body?.ids, req.body?.portfolio_id, req.body?.copy === true);
  });
  app.post<{ Body: { ids?: unknown } }>("/portfolio/items/delete", async (req, reply) => {
    const user = await requireUser(req, reply);
    return removeItems(user.id, req.body?.ids);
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

  app.get("/games", async () => ({ games: await cached("games", listGames) }));

  // Fotos de sitios oficiales que no dejan mostrarse desde otro dominio (Union Arena, One Piece y Gundam
  // Japón mandan Cross-Origin-Resource-Policy: same-site). Solo hosts de la lista; el CDN de Vercel la guarda una semana.
  app.get<{ Querystring: { u?: string } }>("/img", async (req, reply) => {
    let url: URL;
    try { url = new URL(req.query.u ?? ""); } catch { return reply.code(400).send({ error: "url inválida" }); }
    if (url.protocol !== "https:" || !PROXY_HOSTS.has(url.hostname)) return reply.code(400).send({ error: "host no permitido" });
    // Sin seguir redirecciones (no saltar a otro host), con tiempo límite y tope de tamaño; nada de SVG (puede traer scripts).
    let r: Response | null = null;
    for (let hop = 0; hop < 3; hop++) {
      r = await fetch(url, { headers: { referer: `${url.origin}/` }, redirect: "manual", signal: AbortSignal.timeout(8000) }).catch(() => null);
      const loc = r && r.status >= 300 && r.status < 400 ? r.headers.get("location") : null;
      if (!loc) break;
      try { url = new URL(loc, url); } catch { r = null; break; }
      if (url.protocol !== "https:" || !PROXY_HOSTS.has(url.hostname)) { r = null; break; }
    }
    const type = (r?.headers.get("content-type") ?? "").toLowerCase();
    if (!r?.ok || !/^image\/(jpeg|png|webp|gif|avif)\b/.test(type)) return reply.code(404).send({ error: "sin imagen" });
    const body = Buffer.from(await r.arrayBuffer());
    if (body.length > 8 * 1024 * 1024) return reply.code(404).send({ error: "sin imagen" });
    return reply
      .header("content-type", type)
      .header("content-security-policy", "default-src 'none'; sandbox")
      .header("cache-control", "public, max-age=604800, s-maxage=604800, immutable")
      .send(body);
  });

  // Todos los sets de un juego con su imagen (vista de sets en Buscar).
  app.get<{ Params: { id: string } }>("/games/:id/sets", async (req, reply) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return reply.code(400).send({ error: "id inválido" });
    return { sets: await cached(`game-sets:${id}`, () => listGameSets(id)) };
  });

  app.get<{ Querystring: { game?: string; set?: string } }>("/filters", async (req, reply) => {
    const game = num(req.query.game);
    if (!game) return reply.code(400).send({ error: "falta game" });
    const set = num(req.query.set);
    return cached(`filters:${game}:${set ?? 0}`, () => getFilters(game, set));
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
  // ?lang=jp = ventas de la versión japonesa (se busca con "japanese"). Pokémon (Japón) siempre es jp.
  app.get<{ Params: { id: string }; Querystring: { lang?: string } }>("/cards/:id/ebay", async (req, reply) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return reply.code(400).send({ error: "id inválido" });
    const data = await getEbay(id, req.query.lang === "both" ? "both" : req.query.lang === "jp" ? "jp" : "en");
    if (!data) return reply.code(404).send({ error: "No encontrada" });
    if (data === "no_jp") return reply.code(404).send({ error: "Este juego no tiene versión japonesa" });
    reply.header("cache-control", "public, max-age=300");
    return data;
  });

  // Certificadas PSA de la carta (de nuestra BD): cada grado con su mediana de eBay. Pide PSA 10 si aún no lo tenemos.
  // ?grade=psa9 = el grado que se eligió en la lista de la ficha: también se pide.
  app.get<{ Params: { id: string }; Querystring: { grade?: string } }>("/cards/:id/graded", async (req, reply) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return reply.code(400).send({ error: "id inválido" });
    const m = req.query.grade?.match(/^psa(10|[1-9])$/);
    const data = await getGraded(id, m ? (`psa${m[1]}` as Grade) : undefined);
    if (!data) return reply.code(404).send({ error: "No encontrada" });
    reply.header("cache-control", "public, max-age=300");
    return data;
  });

  // Ventas de eBay leídas desde el navegador de Claude con la sesión de eBay del proyecto (eBay pide sesión para ver
  // vendidas). La fila es pública (solo dice qué cartas buscar); los resultados piden EBAY_INGEST_TOKEN.
  app.get<{ Querystring: { limit?: string } }>("/ebay/queue", async (req, reply) => {
    const limit = Math.min(Math.max(Number(req.query.limit) || 40, 1), 3600);
    const items = await pickQueue(limit);
    reply.header("cache-control", "no-store");
    // name/number/set_name: para que el registro de la extensión diga qué carta busca. why: la extensión (3.5) hace
    // primero lo bajo demanda (portafolio / abierta) y deja el relleno para después.
    return { items: items.map(({ product_id, lang, grade, url, name, number, set_name, why }) => ({ product_id, lang, ...(grade ? { grade } : {}), url, name, number, set_name, why })) };
  });
  app.get<{ Querystring: { limit?: string } }>("/collector/queue", async (req, reply) => {
    const limit = Math.min(Math.max(Number(req.query.limit) || 40, 1), 600);
    reply.header("cache-control", "no-store");
    const [ebay, pc] = await Promise.all([pickUnifiedQueue(limit), pcCardQueue(limit)]);
    return { ebay, pc_cards: pc };
  });

  // Cuerpo (JSON, también como text/plain para poder mandarlo sin CORS desde ebay.com):
  // { token, results: [{ product_id, lang, grade?, blocked?: true, cards?: [[título, precio, leyenda], ...] }] }
  app.post("/ebay/results", async (req, reply) => {
    const expected = process.env.EBAY_INGEST_TOKEN ?? "";
    let body: { token?: string; results?: { product_id: number; lang: Lang; grade?: string; blocked?: boolean; cards?: string[][] }[] };
    try {
      body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body as typeof body);
    } catch {
      return reply.code(400).send({ error: "JSON inválido" });
    }
    const given = Buffer.from(String(body?.token ?? ""));
    const tokenKey = `ingest-fail|${clientIp(req)}`;
    await check(tokenKey, 20, 3600);
    if (!expected || given.length !== expected.length || !timingSafeEqual(given, Buffer.from(expected))) {
      await failed(tokenKey, 3600);
      return reply.code(401).send({ error: "token inválido" });
    }
    const results = Array.isArray(body.results) ? body.results.slice(0, 600) : [];
    const mxnPerUsd = await mxnRate();
    const saved: Record<string, number> = {};
    const details: { product_id: number; lang: Lang; grade: string; status: string; avg: number | null }[] = [];
    for (const r of results) {
      if (!Number.isInteger(r.product_id) || (r.lang !== "en" && r.lang !== "jp")) continue;
      const grade = (r.grade ?? "") as Grade;
      if (grade !== "" && !/^psa([1-9]|10)$/.test(grade)) continue;
      const [item] = (await pickOne(r.product_id, r.lang, grade)) ?? [];
      if (!item) continue;
      let status: string;
      if (r.blocked) status = await saveResult(item, { blocked: true });
      else {
        const sales = (Array.isArray(r.cards) ? r.cards : []).slice(0, 80)
          .map((c) => saleFromParts(String(c?.[0] ?? ""), String(c?.[1] ?? ""), String(c?.[2] ?? ""), mxnPerUsd))
          .filter((x) => x !== null);
        status = await saveResult(item, { sales: filterSales(item, sales) });
      }
      saved[status] = (saved[status] ?? 0) + 1;
      const { rows: price } = await pool.query<{ avg: number | null }>(
        `select avg_price::float8 as avg from ebay_sales where product_id = $1 and lang = $2 and grade = $3`,
        [r.product_id, r.lang, grade],
      );
      details.push({ product_id: r.product_id, lang: r.lang, grade, status, avg: price[0]?.avg ?? null });
    }
    return { saved, results: details };
  });

  // PriceCharting (cartas japonesas): la extensión de la PC pide qué sets leer y manda sus filas. Mismo token que eBay.
  // Tras 20 tokens equivocados en una hora desde la misma IP, se deja de aceptar (contra adivinarlo).
  const ingestOk = async (req: { ip: string; headers: Record<string, string | string[] | undefined> }, token: unknown) => {
    const key = `ingest-fail|${clientIp(req)}`;
    await check(key, 20, 3600);
    const expected = process.env.EBAY_INGEST_TOKEN ?? "";
    const given = Buffer.from(String(token ?? ""));
    const ok = !!expected && given.length === expected.length && timingSafeEqual(given, Buffer.from(expected));
    if (!ok) await failed(key, 3600);
    return ok;
  };
  const jsonBody = (body: unknown) => {
    try {
      return (typeof body === "string" ? JSON.parse(body) : body) as Record<string, unknown> | null;
    } catch {
      return null;
    }
  };
  app.get<{ Querystring: { limit?: string } }>("/pc/queue", async (req, reply) => {
    reply.header("cache-control", "no-store");
    return pcQueue(Math.min(Math.max(Number(req.query.limit) || 40, 1), 300));
  });
  // { token, slugs: ["one-piece-japanese-romance-dawn", ...] } con los sets encontrados en las categorías.
  app.post("/pc/sets", async (req, reply) => {
    const body = jsonBody(req.body);
    if (!body) return reply.code(400).send({ error: "JSON inválido" });
    if (!(await ingestOk(req, body.token))) return reply.code(401).send({ error: "token inválido" });
    return { saved: await saveSets(body.slugs) };
  });
  // { token, slug, blocked?: true, rows?: [[id, título, precio, "/game/..."], ...] } de un set.
  app.post("/pc/results", async (req, reply) => {
    const body = jsonBody(req.body);
    if (!body) return reply.code(400).send({ error: "JSON inválido" });
    if (!(await ingestOk(req, body.token))) return reply.code(401).send({ error: "token inválido" });
    const slug = String(body.slug ?? "");
    return saveSetResult(slug, body.blocked ? { blocked: true } : { rows: body.rows });
  });
  // { token }: lista de espera de la extensión (cartas pedidas bajo demanda y lo que sigue en cada fila). Solo lee.
  app.post("/espera", async (req, reply) => {
    const body = jsonBody(req.body);
    if (!body) return reply.code(400).send({ error: "JSON inválido" });
    if (!(await ingestOk(req, body.token))) return reply.code(401).send({ error: "token inválido" });
    reply.header("cache-control", "no-store");
    return waitlist();
  });
  // Cartas por leer una por una (PSA 10 / PSA 9): portafolios, abiertas y luego por popularidad.
  app.get<{ Querystring: { limit?: string } }>("/pc/cards/queue", async (req, reply) => {
    reply.header("cache-control", "no-store");
    return { cards: await pcCardQueue(Math.min(Math.max(Number(req.query.limit) || 50, 1), 600)) };
  });
  // { token, items: [{ pcId, blocked?, psa10?, psa10Sales?: [{date,title,price}], psa9Sales? }] } (hasta 20).
  app.post("/pc/cards/results", async (req, reply) => {
    const body = jsonBody(req.body);
    if (!body) return reply.code(400).send({ error: "JSON inválido" });
    if (!(await ingestOk(req, body.token))) return reply.code(401).send({ error: "token inválido" });
    const items = Array.isArray(body.items) ? body.items.slice(0, 20) : [];
    const out = [];
    for (const it of items) out.push(await saveCardResult((it ?? {}) as Parameters<typeof saveCardResult>[0]));
    return { results: out };
  });

  app.get<{ Params: { id: string } }>("/cards/:id", async (req, reply) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return reply.code(400).send({ error: "id inválido" });
    const card = await getCard(id);
    if (!card) return reply.code(404).send({ error: "no encontrada" });
    return card;
  });

  // Diagnóstico de precios: la web pública puede ignorarlo; el admin y las pruebas lo usan para explicar la decisión.
  app.get<{ Params: { id: string } }>("/cards/:id/pricing", async (req, reply) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return reply.code(400).send({ error: "id inválido" });
    return { product_id: id, decisions: await getPricingDecision(id) };
  });

  // Los datos cambian una vez por semana: el CDN de Vercel lo guarda 1 hora.
  app.get<{ Querystring: { game?: string } }>("/explore", async (req, reply) => {
    reply.header("cache-control", "public, s-maxage=3600, stale-while-revalidate=86400");
    const game = num(req.query.game);
    return cached(`explore:${game ?? 0}`, () => getExplore(game));
  });

  // Gráfica del índice por periodo. 6 y 12 meses son del plan Coleccionista: se revisa el plan aquí, no en la app.
  app.get<{ Querystring: { game?: string; period?: string } }>("/explore/history", async (req, reply) => {
    reply.header("cache-control", "no-store");
    const period = periodOf(req.query.period);
    if (!period) return reply.code(400).send({ error: "Periodo inválido." });
    if (period.pro) {
      const user = await userFromHeader(req.headers.authorization);
      if (!canUsePeriod(period, user?.plan)) {
        return reply.code(403).send({ error: `La gráfica de ${period.label} es del plan Coleccionista.`, locked: true });
      }
    }
    return getIndexHistory(num(req.query.game) ?? 0, period.weeks);
  });

  app.get("/fx", async (_req, reply) => {
    reply.header("cache-control", "public, s-maxage=3600, stale-while-revalidate=86400");
    const { rows } = await (await import("./db.js")).pool.query("select currency, rate, updated_at from fx_rates");
    return { rates: Object.fromEntries(rows.map((r) => [r.currency, Number(r.rate)])) };
  });

  // País del visitante (Vercel lo manda en x-vercel-ip-country) para elegir moneda e idioma por defecto.
  // No se guarda en ningún lado; cada visitante recibe el suyo (sin caché compartida).
  app.get("/geo", async (req, reply) => {
    reply.header("cache-control", "private, no-store");
    const raw = req.headers["x-vercel-ip-country"];
    const country = typeof raw === "string" && /^[A-Z]{2}$/.test(raw) ? raw : null;
    return { country };
  });

  app.get("/sync/status", async () => ({ last: await lastSync() }));

  return app;
}
