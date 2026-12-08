// Panel de admin LOCAL. Corre solo en la PC de Ogar: escucha en 127.0.0.1 (nadie más en la red ni en internet lo ve),
// pide contraseña, y lee la base en transacciones de solo lectura. Nunca se publica en Vercel (nada lo importa).
// Uso:  npm run admin -w api              (la primera vez pide crear la contraseña)
//       npm run admin -w api -- --password  (cambiarla)
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline";
import { exec } from "node:child_process";
import * as Q from "./queries.js";

const HOST = "127.0.0.1";
const PORT = Number(process.env.ADMIN_PORT ?? 4848);
const DIR = join(homedir(), ".micolector");
const CONFIG = join(DIR, "admin.json");
const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), "public");
const SESSION_HOURS = 8;

// ---------- contraseña (solo el hash scrypt, fuera del repo, en %USERPROFILE%\.micolector\admin.json) ----------
type Cfg = { salt: string; hash: string };
const hashPw = (pw: string, salt: string) => scryptSync(pw, salt, 64, { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }).toString("hex");

function ask(question: string, hidden = true): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const out = rl as unknown as { _writeToOutput: (s: string) => void; output: NodeJS.WriteStream };
    if (hidden) out._writeToOutput = (s: string) => { if (s.includes(question)) out.output.write(s); else if (!/[\r\n]/.test(s)) out.output.write("*"); };
    rl.question(question, (a) => { rl.close(); process.stdout.write("\n"); resolve(a); });
  });
}

async function setPassword(): Promise<Cfg> {
  console.log("\nCrea la contraseña del panel (mínimo 12 caracteres; no la uses en ningún otro lado).");
  for (;;) {
    const a = await ask("Contraseña: ");
    if (a.length < 12) { console.log("Muy corta: usa al menos 12 caracteres."); continue; }
    const b = await ask("Repítela: ");
    if (a !== b) { console.log("No coinciden, otra vez."); continue; }
    const salt = randomBytes(16).toString("hex");
    const cfg = { salt, hash: hashPw(a, salt) };
    mkdirSync(DIR, { recursive: true });
    writeFileSync(CONFIG, JSON.stringify(cfg), { mode: 0o600 });
    console.log(`Guardada (solo el hash) en ${CONFIG}\n`);
    return cfg;
  }
}

function checkPw(cfg: Cfg, pw: string) {
  const a = Buffer.from(hashPw(pw, cfg.salt), "hex"), b = Buffer.from(cfg.hash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

// ---------- sesiones en memoria (se borran al cerrar el panel) e intentos fallidos ----------
const sessions = new Map<string, number>();
let fails = 0, lockedUntil = 0;

function cookieToken(req: IncomingMessage) {
  const m = /(?:^|;\s*)adm=([a-f0-9]{64})/.exec(req.headers.cookie ?? "");
  return m?.[1];
}
function loggedIn(req: IncomingMessage) {
  const t = cookieToken(req);
  const exp = t ? sessions.get(t) : undefined;
  if (!t || !exp) return false;
  if (exp < Date.now()) { sessions.delete(t); return false; }
  return true;
}

// ---------- respuestas ----------
const SEC_HEADERS = {
  "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "same-origin",
  "Cache-Control": "no-store",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
};
function send(res: ServerResponse, status: number, body: string | Buffer, type = "text/plain; charset=utf-8", extra: Record<string, string> = {}) {
  res.writeHead(status, { ...SEC_HEADERS, "Content-Type": type, ...extra });
  res.end(body);
}
const json = (res: ServerResponse, data: unknown) =>
  send(res, 200, JSON.stringify(data, (_k, v) => (typeof v === "bigint" ? Number(v) : v)), "application/json; charset=utf-8");

const FILES: Record<string, [string, string]> = {
  "/app.js": ["app.js", "text/javascript; charset=utf-8"],
  "/app.css": ["app.css", "text/css; charset=utf-8"],
};
const file = (name: string) => readFileSync(join(PUBLIC, name));

function readBody(req: IncomingMessage, max = 4096): Promise<string> {
  return new Promise((resolve, reject) => {
    let s = "";
    req.on("data", (c) => { s += c; if (s.length > max) { reject(new Error("grande")); req.destroy(); } });
    req.on("end", () => resolve(s));
    req.on("error", reject);
  });
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("Falta DATABASE_URL. Ponla en apps\\api\\.env (ver docs/admin.md).");
    process.exit(1);
  }
  let cfg: Cfg | null = existsSync(CONFIG) ? JSON.parse(readFileSync(CONFIG, "utf8")) : null;
  if (!cfg || process.argv.includes("--password")) cfg = await setPassword();
  const conf = cfg;
  Q.connect(url);

  const allowedHosts = new Set([`${HOST}:${PORT}`, `localhost:${PORT}`]);
  const origin = `http://${HOST}:${PORT}`;

  const server = createServer(async (req, res) => {
    try {
      // Contra "DNS rebinding": solo se contesta si la página se abrió como 127.0.0.1 o localhost.
      if (!allowedHosts.has(req.headers.host ?? "")) return send(res, 421, "Host no permitido");
      const u = new URL(req.url ?? "/", origin);
      const path = u.pathname;

      if (req.method === "POST") {
        const o = req.headers.origin;
        if (o && o !== origin && o !== `http://localhost:${PORT}`) return send(res, 403, "Origen no permitido");
        if (path === "/login") {
          if (Date.now() < lockedUntil) {
            const s = Math.ceil((lockedUntil - Date.now()) / 1000);
            return send(res, 303, "", "text/plain", { Location: `/?espera=${s}` });
          }
          const pw = new URLSearchParams(await readBody(req)).get("password") ?? "";
          if (!checkPw(conf, pw)) {
            fails++;
            if (fails >= 5) lockedUntil = Date.now() + 60_000 * 2 ** Math.min(fails - 5, 6); // 1 min, 2, 4... hasta ~1 h
            console.warn(`[${new Date().toLocaleString("es-MX")}] Contraseña incorrecta (${fails})`);
            return send(res, 303, "", "text/plain", { Location: "/?error=1" });
          }
          fails = 0;
          const token = randomBytes(32).toString("hex");
          sessions.set(token, Date.now() + SESSION_HOURS * 3600_000);
          return send(res, 303, "", "text/plain", {
            Location: "/",
            "Set-Cookie": `adm=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_HOURS * 3600}`,
          });
        }
        if (path === "/logout") {
          const t = cookieToken(req);
          if (t) sessions.delete(t);
          return send(res, 303, "", "text/plain", { Location: "/", "Set-Cookie": "adm=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0" });
        }
        return send(res, 404, "No existe");
      }

      if (req.method !== "GET") return send(res, 405, "Método no permitido");
      // El CSS y el JS no tienen datos: se sirven también en la página de entrada.
      if (FILES[path]) return send(res, 200, file(FILES[path][0]), FILES[path][1]);
      if (!loggedIn(req)) {
        if (path.startsWith("/api/")) return send(res, 401, "Inicia sesión");
        if (path === "/") return send(res, 200, file("login.html"), "text/html; charset=utf-8");
        return send(res, 302, "", "text/plain", { Location: "/" });
      }
      if (path === "/") return send(res, 200, file("index.html"), "text/html; charset=utf-8");
      const days = Math.min(Math.max(Number(u.searchParams.get("days")) || 30, 1), 90);
      if (path === "/api/live") return json(res, await Q.live());
      if (path === "/api/traffic") return json(res, await Q.traffic(days));
      if (path === "/api/users") return json(res, await Q.users());
      if (path === "/api/catalog") return json(res, await Q.catalog(u.searchParams.has("fresh")));
      if (path === "/api/health") return json(res, await Q.health());
      if (path === "/api/pricing") return json(res, await Q.pricingDecisions(Number(u.searchParams.get("limit")) || 200));
      return send(res, 404, "No existe");
    } catch (e) {
      console.error(e);
      if (!res.headersSent) send(res, 500, "Error: " + (e instanceof Error ? e.message : String(e)));
    }
  });

  server.listen(PORT, HOST, () => {
    const link = `http://${HOST}:${PORT}`;
    console.log(`\nPanel de admin en ${link}  (solo esta PC; Ctrl+C para cerrarlo)\n`);
    if (!process.argv.includes("--no-abrir")) {
      const cmd = process.platform === "win32" ? `start "" "${link}"` : process.platform === "darwin" ? `open ${link}` : `xdg-open ${link}`;
      exec(cmd, () => {});
    }
  });
}

main();
