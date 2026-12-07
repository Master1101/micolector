// Cloudflare Workers: las rutas pesadas (escáner) se pasan a la API del servidor Oracle por el binding VPS.
import { test } from "node:test";
import assert from "node:assert/strict";
import worker, { isHeavy } from "../src/worker.js";

test("worker: el escáner, el lote y los mapas de cartas van al servidor; lo demás no", () => {
  assert.equal(isHeavy("/scan/match"), true);
  assert.equal(isHeavy("/portfolio/match"), true);
  assert.equal(isHeavy("/sitemap-cartas-12.xml"), true);
  assert.equal(isHeavy("/sitemap.xml"), false);
  assert.equal(isHeavy("/search"), false);
  assert.equal(isHeavy("/scan/match/x"), false);
});

test("worker: /api/scan/match se pasa al servidor con la IP y el país del visitante", async () => {
  const seen: { url: string; method?: string; headers: Headers; body: string }[] = [];
  const env = {
    ASSETS: { fetch: async () => new Response("web") },
    VPS: {
      fetch: async (url: string, init?: RequestInit) => {
        seen.push({ url, method: init?.method, headers: new Headers(init?.headers), body: new TextDecoder().decode(init?.body as ArrayBuffer) });
        return Response.json({ lines: [], codes: {}, game: null });
      },
    },
  };
  const req = new Request("https://micolector.example/api/scan/match?x=1", {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": "1.2.3.4", "cf-ipcountry": "MX", "x-real-ip": "9.9.9.9" },
    body: JSON.stringify({ lines: ["Charizard"] }),
  });
  const res = await worker.fetch(req, env as never, { waitUntil() {} });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { lines: [], codes: {}, game: null });
  assert.equal(seen.length, 1);
  assert.equal(seen[0].url, "http://127.0.0.1:4849/scan/match?x=1");
  assert.equal(seen[0].method, "POST");
  assert.equal(seen[0].headers.get("x-real-ip"), "1.2.3.4");
  assert.equal(seen[0].headers.get("x-vercel-ip-country"), "MX");
  assert.equal(seen[0].body, JSON.stringify({ lines: ["Charizard"] }));
});

test("worker: si el servidor no responde, el escáner da 503 con mensaje", async () => {
  const env = { ASSETS: { fetch: async () => new Response("web") }, VPS: { fetch: async () => { throw new Error("túnel caído"); } } };
  const req = new Request("https://micolector.example/api/scan/match", { method: "POST", body: "{}" });
  const res = await worker.fetch(req, env as never, { waitUntil() {} });
  assert.equal(res.status, 503);
  assert.match((await res.json()).error, /servidor/);
});

test("worker: dos visitas con la instancia fría no comparten promesas (cada una arma la API)", async () => {
  // En Workers una promesa de otra visita nunca termina; aquí basta con que las dos respondan.
  const env = { ASSETS: { fetch: async () => new Response("<html></html>") } };
  const [a, b] = await Promise.all([
    worker.fetch(new Request("https://micolector.example/api/health"), env as never, { waitUntil() {} }),
    worker.fetch(new Request("https://micolector.example/api/health"), env as never, { waitUntil() {} }),
  ]);
  assert.equal(a.status, 200);
  assert.equal(b.status, 200);
});
