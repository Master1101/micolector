-- Analítica propia, más detallada que page_views, para el panel de admin local (ver docs/admin.md).
-- Una fila por página vista. Sigue sin guardar IP, cuenta ni cookies:
--   visitor = huella de un solo día: sha256(sal del día + IP + navegador), recortada. La sal cambia cada día y la de
--   ayer se borra, así que no se puede seguir a nadie de un día a otro ni volver a sacar la IP.
--   is_new  = el navegador no tenía la marca "ya vino" (una bandera, no un identificador).
--   source  = solo el dominio de donde llegó (google.com, instagram.com) o utm_source; null = directo.
-- Se borran solas a los 90 días; el conteo por día de page_views se queda.
create table if not exists visits (
  ts       timestamptz not null default now(),
  route    text not null,
  visitor  text not null,
  is_new   boolean not null default false,
  source   text,
  country  text,
  device   text,
  lang     text,
  logged   boolean not null default false
);
create index if not exists visits_ts_idx on visits (ts desc);

create table if not exists analytics_salt (
  day  date primary key,
  salt text not null
);
