-- Alertas de precio: "avísame si baja de X" o "si sube de Y". Plan gratis: 1 alerta; plan de pago (meta 7): 10.
alter table users add column plan text not null default 'free';

create table price_alerts (
  id              bigserial primary key,
  user_id         bigint not null references users(id) on delete cascade,
  product_id      integer not null references products(id) on delete cascade,
  sub_type        text not null,
  direction       text not null check (direction in ('below', 'above')),
  target          numeric(14,4) not null check (target > 0),
  created_at      timestamptz not null default now(),
  triggered_at    timestamptz,
  triggered_price numeric(12,2),
  seen            boolean not null default false
);
create index price_alerts_user_idx on price_alerts (user_id);
