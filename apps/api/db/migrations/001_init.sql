-- Esquema base de precios. Fuente principal: TCGplayer vía TCGCSV.
-- Los ids de games/sets/products son los mismos de TCGplayer (categoryId, groupId, productId).

create extension if not exists pg_trgm;
create extension if not exists unaccent;

-- unaccent() no es IMMUTABLE; este envoltorio permite usarlo en índices.
create or replace function f_unaccent(text) returns text
  language sql immutable parallel safe strict
  as $$ select public.unaccent('public.unaccent'::regdictionary, $1) $$;

create table games (
  id            integer primary key,          -- TCGplayer categoryId
  name          text not null,
  display_name  text not null,
  enabled       boolean not null default false, -- solo se sincronizan los habilitados
  updated_at    timestamptz not null default now()
);

create table sets (
  id            integer primary key,          -- TCGplayer groupId
  game_id       integer not null references games(id),
  name          text not null,
  abbreviation  text,
  published_on  date,
  source_modified_on timestamptz,              -- modifiedOn de TCGCSV; si no cambia, no se re-descargan productos
  updated_at    timestamptz not null default now()
);
create index sets_game_idx on sets(game_id);

create table products (
  id             integer primary key,         -- TCGplayer productId
  game_id        integer not null references games(id),
  set_id         integer not null references sets(id),
  name           text not null,
  clean_name     text,
  number         text,                        -- número de carta, p. ej. 122/191
  rarity         text,
  is_card        boolean not null default false, -- false = producto sellado/otros
  image_url      text,
  tcgplayer_url  text,
  extended       jsonb not null default '{}'::jsonb,
  search_text    text generated always as (lower(f_unaccent(coalesce(clean_name, name) || ' ' || coalesce(number, '')))) stored,
  updated_at     timestamptz not null default now()
);
create index products_set_idx on products(set_id);
create index products_game_idx on products(game_id);
create index products_search_trgm on products using gin (search_text gin_trgm_ops);

-- Último precio conocido por producto y variante (Normal, Holofoil, Reverse Holofoil, 1st Edition...).
create table prices_current (
  product_id   integer not null references products(id) on delete cascade,
  sub_type     text not null,
  source       text not null default 'tcgplayer',
  low          numeric(12,2),
  mid          numeric(12,2),
  high         numeric(12,2),
  market       numeric(12,2),
  direct_low   numeric(12,2),
  currency     text not null default 'USD',
  updated_at   timestamptz not null default now(),
  primary key (product_id, sub_type, source)
);

-- Un punto por semana (lunes) para gráficas e historial del portafolio.
create table price_history (
  product_id  integer not null references products(id) on delete cascade,
  sub_type    text not null,
  source      text not null default 'tcgplayer',
  week        date not null,
  low         numeric(12,2),
  mid         numeric(12,2),
  market      numeric(12,2),
  primary key (product_id, sub_type, source, week)
);

create table sync_runs (
  id           bigserial primary key,
  source       text not null,
  started_at   timestamptz not null default now(),
  finished_at  timestamptz,
  status       text not null default 'running', -- running | ok | error
  stats        jsonb not null default '{}'::jsonb,
  error        text
);
