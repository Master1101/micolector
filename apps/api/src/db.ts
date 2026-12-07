import pg from "pg";
import { AsyncLocalStorage } from "node:async_hooks";

// numeric -> number (los precios caben sin problema en un double).
pg.types.setTypeParser(1700, (v) => (v === null ? null : Number(v)));
// numeric[] -> number[] (las mini gráficas de Explorar).
const parseNumericArray = pg.types.getTypeParser(1231 as never);
pg.types.setTypeParser(1231 as never, (v) => (parseNumericArray(v) as (string | null)[]).map((x) => (x === null ? null : Number(x))));
// date -> string YYYY-MM-DD (sin zona horaria).
pg.types.setTypeParser(1082, (v) => v);

// En Cloudflare Workers una conexión no puede pasar de una visita a otra: worker.ts abre un pool por visita y lo
// pone aquí con requestPool.run(); todo el código sigue usando `pool` igual que en Node.
export const requestPool = new AsyncLocalStorage<pg.Pool>();

let base: pg.Pool | null = null;
const basePool = () =>
  (base ??= new pg.Pool({
    connectionString: process.env.DATABASE_URL ?? "postgres://micolector:micolector@localhost:5432/micolector",
    max: Number(process.env.PG_POOL_MAX ?? 10),
  }));

export const pool = new Proxy({} as pg.Pool, {
  get(_t, prop) {
    const target = requestPool.getStore() ?? basePool();
    const v = Reflect.get(target, prop, target);
    return typeof v === "function" ? v.bind(target) : v;
  },
});
