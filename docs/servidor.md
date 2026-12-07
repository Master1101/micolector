# Servidor de la base (Oracle Cloud, gratis)

Desde el 7 dic 2026 la base de MiColector vive en un servidor **Always Free** de Oracle Cloud
(Querétaro, ARM 2 núcleos, 12 GB RAM, 100 GB disco, Ubuntu 24.04) con **Postgres 18**. Neon queda solo como respaldo viejo.

## Cómo se conecta la web
- El servidor **no abre el puerto 5432** a internet. Cloudflare llega por un túnel:
  `cloudflared` (servicio en el servidor) → túnel **micolector** → Workers VPC **micolector-db** (127.0.0.1:5432)
  → Hyperdrive **micolector-oracle** → binding `HYPERDRIVE` del Worker (`wrangler.jsonc`).
- `apps/api/src/worker.ts` usa `env.HYPERDRIVE.connectionString` como `DATABASE_URL`.
- La compilación de Cloudflare **no** puede llegar a la base (es privada): las migraciones nuevas se aplican en el servidor.

## Entrar al servidor
Solo desde **Cloud Shell** de Oracle (consola de Oracle › icono de terminal › Cloud Shell): `ssh mc`.
- Credenciales de la base: `~/db.env` (solo en el servidor).
- Respaldo diario: `/var/backups/micolector/micolector-<día>.dump` (7 días, 3:30 a.m. CDMX).

## Copiar de Neon otra vez (si hiciera falta)
`~/neon.url` + `~/copiar-neon.sh` (pg_dump de Neon → pg_restore local). Neon puede tardar >10 s en despertar.
