-- Evidencia inmutable y decisión explicable para el selector de precios.
create table if not exists price_observations (
  id              bigserial primary key,
  product_id      integer not null references products(id) on delete cascade,
  sub_type        text not null,
  source          text not null,
  lang            text,
  price           numeric(12,2) not null,
  sale_date       date,
  observed_at     timestamptz not null default now(),
  evidence_url    text,
  evidence        jsonb not null default '{}'::jsonb
);
create index if not exists price_observations_lookup on price_observations(product_id, sub_type, source, observed_at desc);

create table if not exists price_decisions (
  product_id       integer not null references products(id) on delete cascade,
  sub_type         text not null,
  winner_source    text,
  winner_price     numeric(12,2),
  winner_date      date,
  reason           text not null,
  candidates       jsonb not null default '[]'::jsonb,
  decided_at       timestamptz not null default now(),
  primary key (product_id, sub_type)
);
create index if not exists price_decisions_recent on price_decisions(decided_at desc);

create table if not exists pricing_errors (
  id          bigserial primary key,
  product_id  integer references products(id) on delete set null,
  source      text not null,
  stage       text not null,
  message     text not null,
  detail      jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  resolved_at timestamptz
);
create index if not exists pricing_errors_open on pricing_errors(resolved_at, created_at desc);
