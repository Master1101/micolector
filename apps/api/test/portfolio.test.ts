// Cuentas y portafolio contra Postgres real. Usa ids altos de prueba y correos de prueba; borra todo al final.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { pool } from "../src/db.js";
import { migrate } from "../src/migrate.js";
import { buildApp } from "../src/app.js";
import { hashPassword, verifyPassword } from "../src/auth.js";

process.env.NODE_ENV = "test";
const GAME = 990002, SET = 990002;
const EMAIL = "prueba-portafolio@micolector.test";
let app: Awaited<ReturnType<typeof buildApp>>;

async function cleanup() {
  await pool.query("delete from users where lower(email) like '%@micolector.test'");
  await pool.query("delete from products where game_id = $1", [GAME]);
  await pool.query("delete from sets where id = $1", [SET]);
  await pool.query("delete from games where id = $1", [GAME]);
}

before(async () => {
  await migrate();
  await cleanup();
  await pool.query("insert into games (id, name, display_name, enabled) values ($1, 'Test2', 'Juego portafolio', true)", [GAME]);
  await pool.query("insert into sets (id, game_id, name) values ($1, $2, 'Set Portafolio')", [SET, GAME]);
  await pool.query(
    `insert into products (id, game_id, set_id, name, is_card, main_sub_type) values
       (990101, $1, $2, 'Carta Uno', true, 'Holofoil'), (990102, $1, $2, 'Caja Sellada', false, 'Normal')`,
    [GAME, SET],
  );
  await pool.query(
    `insert into prices_current (product_id, sub_type, market, market_prev) values
       (990101, 'Holofoil', 10, 8), (990101, 'Normal', 2, 2), (990102, 'Normal', 100, 100)`,
  );
  app = await buildApp();
});

after(async () => {
  await cleanup();
  await app.close();
  await pool.end();
});

const auth = (token: string) => ({ authorization: `Bearer ${token}` });

test("hash de contraseña verifica solo la correcta", async () => {
  const h = await hashPassword("secreto123");
  assert.ok(h.startsWith("scrypt$"));
  assert.equal(await verifyPassword("secreto123", h), true);
  assert.equal(await verifyPassword("otra-cosa", h), false);
});

test("registro, inicio de sesión y errores", async () => {
  const bad = await app.inject({ method: "POST", url: "/auth/register", payload: { email: "no-es-correo", password: "12345678" } });
  assert.equal(bad.statusCode, 400);
  const short = await app.inject({ method: "POST", url: "/auth/register", payload: { email: EMAIL, password: "123" } });
  assert.equal(short.statusCode, 400);

  const reg = await app.inject({ method: "POST", url: "/auth/register", payload: { email: EMAIL.toUpperCase(), password: "secreto123", name: "Ogar" } });
  assert.equal(reg.statusCode, 201);
  assert.equal(reg.json().user.email, EMAIL);
  assert.equal(reg.headers["cache-control"], "no-store");

  const dup = await app.inject({ method: "POST", url: "/auth/register", payload: { email: EMAIL, password: "secreto123" } });
  assert.equal(dup.statusCode, 409);

  assert.equal((await app.inject({ method: "POST", url: "/auth/login", payload: { email: EMAIL, password: "mal" } })).statusCode, 401);
  const ok = await app.inject({ method: "POST", url: "/auth/login", payload: { email: ` ${EMAIL} `, password: "secreto123" } });
  assert.equal(ok.statusCode, 200);
  const me = await app.inject({ url: "/me", headers: auth(ok.json().token) });
  assert.equal(me.json().user.name, "Ogar");

  await app.inject({ method: "POST", url: "/auth/logout", headers: auth(ok.json().token) });
  assert.equal((await app.inject({ url: "/me", headers: auth(ok.json().token) })).statusCode, 401);
  assert.equal((await app.inject({ url: "/me" })).statusCode, 401);
});

test("portafolio: agregar varias, sumar, valor total, cambiar y borrar", async () => {
  const { token } = (await app.inject({ method: "POST", url: "/auth/login", payload: { email: EMAIL, password: "secreto123" } })).json();
  assert.equal((await app.inject({ url: "/portfolio" })).statusCode, 401);

  const add = await app.inject({
    method: "POST", url: "/portfolio/items", headers: auth(token),
    payload: { items: [{ product_id: 990101 }, { product_id: 990102, quantity: 2 }, { product_id: 990101, sub_type: "Normal" }] },
  });
  assert.equal(add.statusCode, 200);
  assert.equal(add.json().added, 3);
  // Volver a agregar suma cantidad en la misma variante.
  await app.inject({ method: "POST", url: "/portfolio/items", headers: auth(token), payload: { items: [{ product_id: 990101 }] } });

  let pf = (await app.inject({ url: "/portfolio", headers: auth(token) })).json();
  assert.equal(pf.items.length, 3);
  const holo = pf.items.find((i: { sub_type: string; product_id: number }) => i.product_id === 990101 && i.sub_type === "Holofoil");
  assert.equal(holo.quantity, 2);
  // 2×10 (holo) + 1×2 (normal) + 2×100 (caja) = 222; antes 2×8 + 2 + 200 = 218.
  assert.equal(pf.summary.value, 222);
  assert.equal(pf.summary.cards, 5);
  assert.equal(pf.summary.change_pct, 1.83);

  // La ficha ve dónde está esta carta y en qué variantes.
  const held = (await app.inject({ url: "/portfolio/card/990101", headers: auth(token) })).json();
  assert.deepEqual(held.items.map((i: { sub_type: string; quantity: number }) => `${i.sub_type}:${i.quantity}`).sort(), ["Holofoil:2", "Normal:1"]);
  assert.equal((await app.inject({ url: "/portfolio/card/990101" })).statusCode, 401);
  assert.equal((await app.inject({ method: "PATCH", url: `/portfolio/items/${holo.id}`, headers: auth(token), payload: { quantity: 0 } })).statusCode, 400);
  await app.inject({ method: "PATCH", url: `/portfolio/items/${holo.id}`, headers: auth(token), payload: { quantity: 5 } });
  await app.inject({ method: "DELETE", url: `/portfolio/items/${pf.items.find((i: { product_id: number }) => i.product_id === 990102).id}`, headers: auth(token) });
  pf = (await app.inject({ url: "/portfolio", headers: auth(token) })).json();
  assert.equal(pf.summary.value, 52);

  // Otro usuario no puede tocar entradas ajenas.
  const other = (await app.inject({ method: "POST", url: "/auth/register", payload: { email: "otro@micolector.test", password: "secreto123" } })).json();
  assert.equal((await app.inject({ method: "DELETE", url: `/portfolio/items/${holo.id}`, headers: auth(other.token) })).statusCode, 404);
  assert.equal((await app.inject({ url: "/portfolio", headers: auth(other.token) })).json().items.length, 0);

  const bad = await app.inject({ method: "POST", url: "/portfolio/items", headers: auth(token), payload: { items: [] } });
  assert.equal(bad.statusCode, 400);
});

test("búsqueda de solo producto sellado", async () => {
  const r = (await app.inject(`/search?set=${SET}&sealed=1`)).json().results;
  assert.deepEqual(r.map((x: { id: number }) => x.id), [990102]);
});

test("historial del portafolio usa el último precio conocido en semanas sin dato", async () => {
  const { token } = (await app.inject({ method: "POST", url: "/auth/login", payload: { email: EMAIL, password: "secreto123" } })).json();
  // Quedaron 5 × Holofoil y 1 × Normal de la prueba anterior.
  await pool.query(
    `insert into price_history (product_id, sub_type, week, market) values
       (990101, 'Holofoil', current_date - 14, 8), (990101, 'Holofoil', current_date, 10),
       (990101, 'Normal', current_date - 14, 2)`,
  );
  const unauth = await app.inject({ url: "/portfolio/history" });
  assert.equal(unauth.statusCode, 401);
  const h = (await app.inject({ url: "/portfolio/history?weeks=8", headers: auth(token) })).json();
  assert.equal(h.weeks, 8);
  assert.deepEqual(h.points.map((p: { value: number }) => p.value), [42, 52]);
});

test("alertas: límite del plan gratis, se cumplen con el precio actual y se borran", async () => {
  const { token } = (await app.inject({ method: "POST", url: "/auth/login", payload: { email: EMAIL, password: "secreto123" } })).json();
  assert.equal((await app.inject({ url: "/alerts" })).statusCode, 401);
  const bad = await app.inject({ method: "POST", url: "/alerts", headers: auth(token), payload: { product_id: 990101, direction: "x", target: 5 } });
  assert.equal(bad.statusCode, 400);
  // Holofoil vale 10: "avísame si baja de 12" ya se cumple.
  const ok = await app.inject({ method: "POST", url: "/alerts", headers: auth(token), payload: { product_id: 990101, direction: "below", target: 12 } });
  assert.equal(ok.statusCode, 201);
  const second = await app.inject({ method: "POST", url: "/alerts", headers: auth(token), payload: { product_id: 990101, direction: "above", target: 50 } });
  assert.equal(second.statusCode, 403);
  let list = (await app.inject({ url: "/alerts", headers: auth(token) })).json();
  assert.equal(list.limit, 1);
  assert.equal(list.alerts.length, 1);
  assert.equal(list.alerts[0].sub_type, "Holofoil");
  assert.equal(list.alerts[0].triggered_price, 10);
  assert.equal(list.unseen, 1);
  await app.inject({ method: "POST", url: "/alerts/seen", headers: auth(token) });
  list = (await app.inject({ url: "/alerts", headers: auth(token) })).json();
  assert.equal(list.unseen, 0);
  assert.equal((await app.inject({ method: "DELETE", url: `/alerts/${list.alerts[0].id}`, headers: auth(token) })).statusCode, 200);
  // Ahora sí cabe otra, y "si sube de 50" no se cumple con precio 10.
  await app.inject({ method: "POST", url: "/alerts", headers: auth(token), payload: { product_id: 990101, direction: "above", target: 50 } });
  list = (await app.inject({ url: "/alerts", headers: auth(token) })).json();
  assert.equal(list.alerts[0].triggered_at, null);
});

test("avisos push: suscribe el dispositivo, avisa una sola vez la alerta cumplida y lo borra", async () => {
  const { pushOutbox, validEndpoint, vapidKeys } = await import("../src/push.js");
  const { token } = (await app.inject({ method: "POST", url: "/auth/login", payload: { email: EMAIL, password: "secreto123" } })).json();
  const key = (await app.inject({ url: "/push/key" })).json().key;
  assert.equal(key, (await vapidKeys()).publicKey);
  assert.match(key, /^[A-Za-z0-9_-]{80,}$/);
  // Solo servicios push conocidos (que el servidor no mande peticiones a cualquier lado).
  assert.equal(validEndpoint("https://fcm.googleapis.com/fcm/send/abc"), true);
  assert.equal(validEndpoint("https://wns2-bn3p.notify.windows.com/w/?token=x"), true);
  assert.equal(validEndpoint("https://web.push.apple.com/abc"), true);
  assert.equal(validEndpoint("https://evil.com/fcm.googleapis.com"), false);
  assert.equal(validEndpoint("http://fcm.googleapis.com/x"), false);
  assert.equal(validEndpoint("https://fcm.googleapis.com:8443/x"), false);

  const endpoint = "https://fcm.googleapis.com/fcm/send/prueba-micolector";
  const subscription = { endpoint, keys: { p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM", auth: "tBHItJI5svbpez7KI4CCXg" } };
  assert.equal((await app.inject({ method: "POST", url: "/push/subscribe", payload: { subscription } })).statusCode, 401);
  const bad = await app.inject({ method: "POST", url: "/push/subscribe", headers: auth(token), payload: { subscription: { ...subscription, endpoint: "https://evil.com/x" } } });
  assert.equal(bad.statusCode, 400);
  const ok = await app.inject({ method: "POST", url: "/push/subscribe", headers: auth(token), payload: { subscription, lang: "es", currency: "USD" } });
  assert.equal(ok.statusCode, 200);
  assert.equal((await app.inject({ url: "/push", headers: auth(token) })).json().devices, 1);

  const { pushTriggeredAlerts } = await import("../src/push.js");
  pushOutbox.length = 0;
  // Borra las alertas de la prueba anterior y crea una que ya se cumple (Holofoil vale 10).
  for (const a of (await app.inject({ url: "/alerts", headers: auth(token) })).json().alerts) {
    await app.inject({ method: "DELETE", url: `/alerts/${a.id}`, headers: auth(token) });
  }
  await app.inject({ method: "POST", url: "/alerts", headers: auth(token), payload: { product_id: 990101, direction: "below", target: 12 } });
  await pushTriggeredAlerts();
  const mine = pushOutbox.filter((p) => p.endpoint === endpoint);
  assert.equal(mine.length, 1);
  assert.match(mine[0].msg.title, /Carta Uno bajó a \$10\.00/);
  assert.match(mine[0].msg.url, /\/card\/990101/);
  // La segunda vuelta no repite.
  await pushTriggeredAlerts();
  assert.equal(pushOutbox.filter((p) => p.endpoint === endpoint).length, 1);

  const test = (await app.inject({ method: "POST", url: "/push/test", headers: auth(token) })).json();
  assert.equal(test.sent, 1);
  await app.inject({ method: "POST", url: "/push/unsubscribe", payload: { endpoint } });
  assert.equal((await app.inject({ url: "/push", headers: auth(token) })).json().devices, 0);
});

test("lote: lee cantidades y busca cada línea", async () => {
  const { parseLine } = await import("../src/batch.js");
  assert.deepEqual(parseLine("3x Charizard 4/102"), { qty: 3, text: "Charizard 4/102" });
  assert.deepEqual(parseLine("- Pikachu x2"), { qty: 2, text: "Pikachu" });
  assert.deepEqual(parseLine("2 Booster Box"), { qty: 2, text: "Booster Box" });
  assert.deepEqual(parseLine("Charizard 4/102"), { qty: 1, text: "Charizard 4/102" });
  assert.equal(parseLine("   "), null);

  const { token } = (await app.inject({ method: "POST", url: "/auth/login", payload: { email: EMAIL, password: "secreto123" } })).json();
  assert.equal((await app.inject({ method: "POST", url: "/portfolio/match", payload: { lines: ["x"] } })).statusCode, 401);
  const r = (await app.inject({
    method: "POST", url: "/portfolio/match", headers: auth(token), payload: { lines: ["2x carta uno", "", "caja sellada"], game: GAME },
  })).json();
  assert.equal(r.lines.length, 2);
  assert.equal(r.lines[0].quantity, 2);
  assert.equal(r.lines[0].candidates[0].id, 990101);
  assert.equal(r.lines[1].candidates[0].id, 990102);
});

test("caché: lo público se guarda en el CDN, lo de la sesión nunca", async () => {
  const pub = await app.inject(`/search?set=${SET}`);
  assert.match(String(pub.headers["cache-control"]), /public, s-maxage=600/);
  const card = await app.inject("/cards/990101");
  assert.match(String(card.headers["cache-control"]), /public/);
  const priv = await app.inject("/portfolio");
  assert.doesNotMatch(String(priv.headers["cache-control"] ?? ""), /public/);
  const miss = await app.inject("/cards/999999991");
  assert.equal(miss.headers["cache-control"], undefined);
});

test("avance por set: cartas que tienes, total y valor de las que faltan", async () => {
  const { token } = (await app.inject({ method: "POST", url: "/auth/login", payload: { email: EMAIL, password: "secreto123" } })).json();
  await pool.query("insert into products (id, game_id, set_id, name, is_card, main_sub_type, main_market) values (990103, $1, $2, 'Carta Dos', true, 'Normal', 7.5) on conflict do nothing", [GAME, SET]);
  const r = (await app.inject({ url: `/portfolio/sets?set=${SET}`, headers: auth(token) })).json();
  assert.equal(r.sets.length, 1);
  // Tiene "Carta Uno" (en dos variantes, cuenta una vez); el set tiene 2 cartas (la caja no cuenta).
  assert.equal(r.sets[0].owned, 1);
  assert.equal(r.sets[0].total, 2);
  assert.equal(r.sets[0].missing_value, 7.5);
  assert.equal((await app.inject({ url: "/portfolio/sets" })).statusCode, 401);
});

test("varios portafolios: crear, agregar a uno, mover, copiar, borrar en lote y total de todos", async () => {
  const reg = await app.inject({ method: "POST", url: "/auth/register", payload: { email: "multi@micolector.test", password: "secreto123" } });
  const h = auth(reg.json().token);
  assert.equal((await app.inject({ url: "/portfolios" })).statusCode, 401);

  // Una cuenta nueva tiene un portafolio desde el principio.
  let list = (await app.inject({ url: "/portfolios", headers: h })).json().portfolios;
  assert.equal(list.length, 1);
  const main = list[0].id;
  assert.equal((await app.inject({ method: "POST", url: "/portfolios", headers: h, payload: { name: "  " } })).statusCode, 400);
  const venta = (await app.inject({ method: "POST", url: "/portfolios", headers: h, payload: { name: "Para vender" } })).json();
  assert.equal(venta.name, "Para vender");
  assert.equal((await app.inject({ method: "POST", url: "/portfolios", headers: h, payload: { name: "para VENDER" } })).statusCode, 409);

  // Sin portafolio va al primero; con portafolio, a ese.
  await app.inject({ method: "POST", url: "/portfolio/items", headers: h, payload: { items: [{ product_id: 990101 }, { product_id: 990102 }] } });
  await app.inject({ method: "POST", url: "/portfolio/items", headers: h, payload: { portfolio_id: venta.id, items: [{ product_id: 990101, quantity: 3 }] } });
  // Repetida en la misma petición: se suma en una sola fila.
  await app.inject({ method: "POST", url: "/portfolio/items", headers: h, payload: { portfolio_id: venta.id, items: [{ product_id: 990102 }, { product_id: 990102 }] } });
  const one = (await app.inject({ url: `/portfolio?p=${main}`, headers: h })).json();
  assert.equal(one.summary.cards, 2);
  const sell = (await app.inject({ url: `/portfolio?p=${venta.id}`, headers: h })).json();
  assert.equal(sell.summary.cards, 5);
  assert.equal(sell.items.find((i: { product_id: number }) => i.product_id === 990102).quantity, 2);
  const all = (await app.inject({ url: "/portfolio?p=all", headers: h })).json();
  assert.equal(all.summary.cards, 7);
  assert.equal(all.items[0].portfolio_name.length > 0, true);
  // El historial de todos junta la misma carta de dos portafolios.
  const hist = (await app.inject({ url: "/portfolio/history?weeks=8&p=all", headers: h })).json();
  assert.equal(hist.points.at(-1).value, 40);

  // Portafolio ajeno: 404.
  assert.equal((await app.inject({ url: `/portfolio?p=${venta.id}` , headers: auth((await app.inject({ method: "POST", url: "/auth/login", payload: { email: EMAIL, password: "secreto123" } })).json().token) })).statusCode, 404);

  // Copiar la carta del principal a "Para vender" suma; mover la caja la quita del principal.
  const carta = one.items.find((i: { product_id: number }) => i.product_id === 990101).id;
  const caja = one.items.find((i: { product_id: number }) => i.product_id === 990102).id;
  await app.inject({ method: "POST", url: "/portfolio/items/move", headers: h, payload: { ids: [carta], portfolio_id: venta.id, copy: true } });
  await app.inject({ method: "POST", url: "/portfolio/items/move", headers: h, payload: { ids: [caja], portfolio_id: venta.id } });
  assert.equal((await app.inject({ url: `/portfolio?p=${main}`, headers: h })).json().summary.cards, 1);
  const after = (await app.inject({ url: `/portfolio?p=${venta.id}`, headers: h })).json();
  assert.equal(after.items.find((i: { product_id: number }) => i.product_id === 990101).quantity, 4);
  assert.equal(after.items.find((i: { product_id: number }) => i.product_id === 990102).quantity, 3);

  list = (await app.inject({ url: "/portfolios", headers: h })).json().portfolios;
  assert.deepEqual(list.map((p: { cards: number }) => p.cards), [1, 7]);
  assert.equal((await app.inject({ method: "PATCH", url: `/portfolios/${venta.id}`, headers: h, payload: { name: "Venta" } })).statusCode, 200);

  // Borrar en lote.
  const del = await app.inject({ method: "POST", url: "/portfolio/items/delete", headers: h, payload: { ids: after.items.map((i: { id: number }) => i.id) } });
  assert.equal(del.json().removed, 2);

  // Borrar un portafolio pasando sus cartas a otro; el último no se puede borrar.
  await app.inject({ method: "POST", url: "/portfolio/items", headers: h, payload: { portfolio_id: venta.id, items: [{ product_id: 990101 }] } });
  assert.equal((await app.inject({ method: "DELETE", url: `/portfolios/${venta.id}?move_to=${main}`, headers: h })).statusCode, 200);
  assert.equal((await app.inject({ url: `/portfolio?p=${main}`, headers: h })).json().items[0].quantity, 2);
  assert.equal((await app.inject({ method: "DELETE", url: `/portfolios/${main}`, headers: h })).statusCode, 400);
});
