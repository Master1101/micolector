-- Notificaciones push de las alertas de precio (navegador en Windows/Mac/Android, web instalada en iPhone).
-- Cada dispositivo que acepta avisos guarda aquí su suscripción; el idioma y la moneda son los de ese dispositivo.
create table if not exists push_subscriptions (
  id          bigserial primary key,
  user_id     bigint not null references users(id) on delete cascade,
  endpoint    text not null unique,
  p256dh      text not null,
  auth        text not null,
  lang        text not null default 'es',
  currency    text not null default 'MXN',
  user_agent  text,
  created_at  timestamptz not null default now(),
  last_ok_at  timestamptz,
  fails       int not null default 0
);
create index if not exists push_subscriptions_user_idx on push_subscriptions (user_id);

-- Llaves VAPID del sitio (se crean solas la primera vez si no están en las variables de entorno).
create table if not exists app_keys (
  name       text primary key,
  value      jsonb not null,
  created_at timestamptz not null default now()
);

-- Cuándo se mandó el aviso push de una alerta cumplida (null = falta).
alter table price_alerts add column if not exists pushed_at timestamptz;
-- Las que ya se cumplieron antes de tener push no se avisan de golpe.
update price_alerts set pushed_at = now() where triggered_at is not null and pushed_at is null;
