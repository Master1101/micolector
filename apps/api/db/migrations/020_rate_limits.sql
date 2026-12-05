-- Límites de intentos (login, registro, Ayuda, escáner...). Una fila por llave y ventana de tiempo.
-- La llave va con hash (no se guarda la IP ni el correo en claro) y las filas viejas se borran solas.
create table if not exists rate_limits (
  key text not null,
  bucket timestamptz not null,
  hits int not null default 1,
  primary key (key, bucket)
);
create index if not exists rate_limits_bucket on rate_limits (bucket);
