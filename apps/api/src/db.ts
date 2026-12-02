import pg from "pg";

// numeric -> number (los precios caben sin problema en un double).
pg.types.setTypeParser(1700, (v) => (v === null ? null : Number(v)));
// date -> string YYYY-MM-DD (sin zona horaria).
pg.types.setTypeParser(1082, (v) => v);

export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL ?? "postgres://micolector:micolector@localhost:5432/micolector",
  max: Number(process.env.PG_POOL_MAX ?? 10),
});
