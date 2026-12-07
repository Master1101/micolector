import { readdir, readFile } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { pool } from "./db.js";

// Se calcula al migrar (en Cloudflare Workers import.meta.url no existe, y ahí nunca se migra).
const migrationsDir = () => join(dirname(fileURLToPath(import.meta.url)), "..", "db", "migrations");

export async function migrate() {
  // Crear la tabla de control también bajo el candado: dos procesos en una base nueva chocaban aquí.
  {
    const client = await pool.connect();
    try {
      await client.query("begin");
      await client.query("select pg_advisory_xact_lock(727001)");
      await client.query(`create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())`);
      await client.query("commit");
    } catch (e) {
      await client.query("rollback");
      throw e;
    } finally {
      client.release();
    }
  }
  const done = new Set((await pool.query<{ name: string }>("select name from schema_migrations")).rows.map((r) => r.name));
  const files = (await readdir(migrationsDir())).filter((f) => f.endsWith(".sql")).sort();
  for (const f of files) {
    if (done.has(f)) continue;
    const sql = await readFile(join(migrationsDir(), f), "utf8");
    const client = await pool.connect();
    try {
      await client.query("begin");
      // Un solo proceso migra a la vez (pruebas en paralelo, sync y backfill juntos); el que espera vuelve a revisar.
      await client.query("select pg_advisory_xact_lock(727001)");
      const again = await client.query("select 1 from schema_migrations where name = $1", [f]);
      if (again.rowCount) {
        await client.query("commit");
        continue;
      }
      await client.query(sql);
      await client.query("insert into schema_migrations(name) values ($1)", [f]);
      await client.query("commit");
      console.log(`migración aplicada: ${f}`);
    } catch (e) {
      await client.query("rollback");
      throw e;
    } finally {
      client.release();
    }
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  migrate()
    .then(() => pool.end())
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}
