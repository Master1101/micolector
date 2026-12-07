// Fastify "de bolsillo" para Cloudflare Workers. Fastify de verdad no corre ahí: arma su router y sus validadores
// con new Function(), y Workers prohíbe generar código. Esto implementa solo lo que usa app.ts (rutas con :params,
// ganchos onSend, manejador de errores, CORS e inject) con el mismo comportamiento. wrangler.jsonc lo pone en lugar de
// "fastify" y "@fastify/cors" al empaquetar; en Node (servidor local y pruebas) se sigue usando Fastify.
// `npm run test:worker -w api` corre todas las pruebas de la API con esta versión.

type Headers = Record<string, string | string[] | undefined>;
type Handler = (req: Req, reply: Reply) => unknown;
type OnSend = (req: Req, reply: Reply, payload: unknown) => Promise<unknown> | unknown;
type ErrorHandler = (err: unknown, req: Req, reply: Reply) => unknown;
type CorsOrigin = (origin: string | undefined, cb: (err: Error | null, allow: boolean | string) => void) => void;

interface Req {
  method: string;
  url: string;
  headers: Headers;
  params: Record<string, string>;
  query: Record<string, string | string[]>;
  body: unknown;
  ip: string;
  routeOptions: { url?: string };
}

interface Route {
  method: string;
  path: string;
  re: RegExp;
  keys: string[];
  params: number;
  handler: Handler;
}

export interface InjectOptions {
  method?: string;
  url: string;
  headers?: Record<string, string>;
  payload?: unknown;
  remoteAddress?: string;
}

export interface InjectResponse {
  statusCode: number;
  headers: Record<string, string | string[]>;
  body: string;
  rawPayload: Buffer;
  payload: string;
  json(): unknown;
}

class HttpError extends Error {
  constructor(public statusCode: number, message: string, public code?: string) {
    super(message);
  }
}

class Reply {
  statusCode = 200;
  sent = false;
  payload: unknown = undefined;
  private h = new Map<string, string | string[]>();
  constructor(public request: Req) {}
  code(n: number) {
    this.statusCode = n;
    return this;
  }
  status(n: number) {
    return this.code(n);
  }
  header(k: string, v: unknown) {
    const key = k.toLowerCase();
    if (key === "set-cookie") {
      const prev = this.h.get(key);
      this.h.set(key, [...(prev ? ([] as string[]).concat(prev) : []), String(v)]);
    } else this.h.set(key, String(v));
    return this;
  }
  headers(obj: Record<string, unknown>) {
    for (const [k, v] of Object.entries(obj)) this.header(k, v);
    return this;
  }
  getHeader(k: string) {
    return this.h.get(k.toLowerCase());
  }
  getHeaders() {
    return Object.fromEntries(this.h);
  }
  hasHeader(k: string) {
    return this.h.has(k.toLowerCase());
  }
  removeHeader(k: string) {
    this.h.delete(k.toLowerCase());
    return this;
  }
  type(t: string) {
    return this.header("content-type", t);
  }
  send(payload?: unknown) {
    this.payload = payload;
    this.sent = true;
    return this;
  }
  redirect(url: string, code = 302) {
    return this.code(code).header("location", url).send();
  }
  allHeaders() {
    return this.h;
  }
}

function compile(path: string): { re: RegExp; keys: string[] } {
  const keys: string[] = [];
  const src = path
    .split(/(:[A-Za-z_][A-Za-z0-9_]*)/)
    .map((part) => {
      if (part.startsWith(":")) {
        keys.push(part.slice(1));
        return "([^/]+)";
      }
      return part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    })
    .join("");
  return { re: new RegExp(`^${src}/?$`), keys };
}

function parseQuery(search: string): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  for (const [k, v] of new URLSearchParams(search)) {
    const prev = out[k];
    out[k] = prev === undefined ? v : ([] as string[]).concat(prev, v);
  }
  return out;
}

const decode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

function toBuffer(payload: unknown): Buffer {
  if (payload === undefined || payload === null) return Buffer.alloc(0);
  if (Buffer.isBuffer(payload)) return payload;
  if (payload instanceof Uint8Array) return Buffer.from(payload);
  if (payload instanceof ArrayBuffer) return Buffer.from(payload);
  return Buffer.from(String(payload));
}

export class MiniFastify {
  private routes: Route[] = [];
  private onSend: OnSend[] = [];
  private errorHandler: ErrorHandler | null = null;
  cors: { origin?: CorsOrigin | boolean | string } | null = null;
  bodyLimit: number;
  log = {
    info: (...a: unknown[]) => console.log(...a),
    warn: (...a: unknown[]) => console.warn(...a),
    error: (...a: unknown[]) => console.error(...a),
    debug: () => {},
  };

  constructor(opts: { bodyLimit?: number } = {}) {
    this.bodyLimit = opts.bodyLimit ?? 1024 * 1024;
  }

  private add(method: string, path: string, a: unknown, b?: unknown) {
    const handler = (typeof a === "function" ? a : b) as Handler;
    const { re, keys } = compile(path);
    this.routes.push({ method, path, re, keys, params: keys.length, handler });
    // Las rutas fijas ganan a las que tienen :params (como en Fastify); si no, en el orden en que se declararon.
    this.routes.sort((x, y) => x.params - y.params);
    return this;
  }
  get(path: string, a: unknown, b?: unknown) {
    return this.add("GET", path, a, b);
  }
  post(path: string, a: unknown, b?: unknown) {
    return this.add("POST", path, a, b);
  }
  put(path: string, a: unknown, b?: unknown) {
    return this.add("PUT", path, a, b);
  }
  patch(path: string, a: unknown, b?: unknown) {
    return this.add("PATCH", path, a, b);
  }
  delete(path: string, a: unknown, b?: unknown) {
    return this.add("DELETE", path, a, b);
  }
  addHook(name: string, fn: OnSend) {
    if (name !== "onSend") throw new Error(`mini-fastify: gancho ${name} no soportado`);
    this.onSend.push(fn);
    return this;
  }
  setErrorHandler(fn: ErrorHandler) {
    this.errorHandler = fn;
    return this;
  }
  async register(plugin: (app: MiniFastify, opts: unknown) => unknown, opts?: unknown) {
    await plugin(this, opts ?? {});
    return this;
  }
  async ready() {
    return this;
  }
  async close() {}

  private find(method: string, path: string) {
    let allowed = false;
    for (const r of this.routes) {
      const m = r.re.exec(path);
      if (!m) continue;
      if (r.method === method || (method === "HEAD" && r.method === "GET")) {
        const params: Record<string, string> = {};
        r.keys.forEach((k, i) => (params[k] = decode(m[i + 1])));
        return { route: r, params };
      }
      allowed = true;
    }
    return { route: null, params: {}, allowed };
  }

  private corsHeaders(req: Req, reply: Reply): Promise<boolean> {
    const origin = req.headers.origin as string | undefined;
    const opt = this.cors?.origin;
    if (!this.cors) return Promise.resolve(false);
    return new Promise((resolve) => {
      const apply = (allow: boolean | string) => {
        reply.header("vary", "Origin");
        if (allow === true && origin) reply.header("access-control-allow-origin", origin);
        else if (typeof allow === "string" && allow) reply.header("access-control-allow-origin", allow);
        resolve(!!allow);
      };
      if (typeof opt === "function") opt(origin, (_e, allow) => apply(allow));
      else apply(opt ?? "*");
    });
  }

  async inject(opts: InjectOptions | string): Promise<InjectResponse> {
    const o: InjectOptions = typeof opts === "string" ? { url: opts } : opts;
    const method = (o.method ?? "GET").toUpperCase();
    const headers: Headers = {};
    for (const [k, v] of Object.entries(o.headers ?? {})) headers[k.toLowerCase()] = v;
    const qIndex = o.url.indexOf("?");
    const path = qIndex === -1 ? o.url : o.url.slice(0, qIndex);
    const search = qIndex === -1 ? "" : o.url.slice(qIndex + 1);
    const req: Req = {
      method,
      url: o.url,
      headers,
      params: {},
      query: parseQuery(search),
      body: undefined,
      ip: o.remoteAddress ?? "127.0.0.1",
      routeOptions: {},
    };
    const reply = new Reply(req);

    try {
      // CORS (mismo comportamiento que @fastify/cors: preflight OPTIONS responde 204).
      if (this.cors) {
        await this.corsHeaders(req, reply);
        if (method === "OPTIONS" && headers["access-control-request-method"]) {
          reply.header("access-control-allow-methods", "GET,HEAD,PUT,PATCH,POST,DELETE");
          const rh = headers["access-control-request-headers"];
          if (rh) reply.header("access-control-allow-headers", String(rh));
          reply.header("content-length", "0");
          reply.code(204).send();
          return await this.finish(req, reply);
        }
      }

      const { route, params } = this.find(method, path);
      if (!route) {
        reply.code(404).send({ message: `Route ${method}:${path} not found`, error: "Not Found", statusCode: 404 });
        return await this.finish(req, reply);
      }
      req.params = params;
      req.routeOptions = { url: route.path };
      req.body = this.parseBody(headers, o.payload);

      const result = await route.handler(req, reply);
      if (!reply.sent && result !== undefined && result !== reply) reply.send(result);
    } catch (err) {
      await this.handleError(err, req, reply);
    }
    return this.finish(req, reply);
  }

  private parseBody(headers: Headers, payload: unknown): unknown {
    if (payload === undefined || payload === null) return undefined;
    if (typeof payload === "object" && !Buffer.isBuffer(payload) && !(payload instanceof Uint8Array)) {
      headers["content-type"] ??= "application/json";
      return payload;
    }
    const buf = toBuffer(payload);
    if (buf.length > this.bodyLimit) throw new HttpError(413, "Request body is too large", "FST_ERR_CTP_BODY_TOO_LARGE");
    if (buf.length === 0) return undefined;
    const type = String(headers["content-type"] ?? "");
    if (/^application\/(.*\+)?json/i.test(type)) {
      try {
        return JSON.parse(buf.toString("utf8"));
      } catch {
        throw new HttpError(400, "Body is not valid JSON but content-type is set to 'application/json'", "FST_ERR_CTP_INVALID_JSON_BODY");
      }
    }
    if (/^text\/plain/i.test(type)) return buf.toString("utf8");
    if (!type) return buf.toString("utf8");
    throw new HttpError(415, `Unsupported Media Type: ${type}`, "FST_ERR_CTP_INVALID_MEDIA_TYPE");
  }

  private async handleError(err: unknown, req: Req, reply: Reply) {
    // Lo que ya se iba a mandar se descarta, como en Fastify.
    reply.sent = false;
    if (this.errorHandler) {
      try {
        const r = await this.errorHandler(err, req, reply);
        if (!reply.sent && r !== undefined && r !== reply) reply.send(r);
        if (reply.sent) return;
      } catch (e) {
        err = e;
      }
    }
    const status = (err as { statusCode?: number }).statusCode ?? 500;
    reply.code(status).send({ statusCode: status, error: status >= 500 ? "Internal Server Error" : "Error", message: (err as Error).message });
  }

  private async finish(req: Req, reply: Reply): Promise<InjectResponse> {
    let payload = reply.payload;
    if (reply.statusCode === 204 || reply.statusCode === 304) payload = undefined;
    // Igual que Fastify: objetos a JSON; texto como texto; bytes como bytes.
    const isBytes = Buffer.isBuffer(payload) || payload instanceof Uint8Array;
    if (payload !== undefined && !isBytes && typeof payload !== "string") {
      payload = JSON.stringify(payload);
      if (!reply.hasHeader("content-type")) reply.type("application/json; charset=utf-8");
    } else if (typeof payload === "string" && !reply.hasHeader("content-type")) {
      reply.type("text/plain; charset=utf-8");
    } else if (isBytes && !reply.hasHeader("content-type")) {
      reply.type("application/octet-stream");
    }
    for (const hook of this.onSend) {
      try {
        const next = await hook(req, reply, payload);
        if (next !== undefined) payload = next;
      } catch (err) {
        await this.handleError(err, req, reply);
        payload = typeof reply.payload === "string" || reply.payload === undefined ? reply.payload : JSON.stringify(reply.payload);
        break;
      }
    }
    const raw = req.method === "HEAD" ? Buffer.alloc(0) : toBuffer(payload);
    if (!reply.hasHeader("content-length") && reply.statusCode !== 204) reply.header("content-length", String(toBuffer(payload).length));
    const body = raw.toString("utf8");
    const headers: Record<string, string | string[]> = {};
    for (const [k, v] of reply.allHeaders()) headers[k] = v;
    return { statusCode: reply.statusCode, headers, body, payload: body, rawPayload: raw, json: () => JSON.parse(body) };
  }
}

export default function Fastify(opts?: { bodyLimit?: number; logger?: unknown }) {
  return new MiniFastify(opts);
}
export { Fastify };
export type FastifyReply = Reply;
export type FastifyRequest = Req;
export type FastifyInstance = MiniFastify;
