-- Monitoreo de errores propio (sin servicios externos): errores del servidor y de la web, agrupados.
-- Una fila por error distinto (huella); se cuentan las repeticiones. No guarda IP, usuario ni correo.
create table if not exists app_errors (
  id bigserial primary key,
  source text not null,              -- 'api' o 'web'
  fingerprint text not null,
  message text not null,
  detail text,                       -- primeras líneas del stack
  route text,
  count int not null default 1,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  unique (source, fingerprint)
);
create index if not exists app_errors_last_seen on app_errors (last_seen desc);
