-- Precios de PriceCharting de las cartas japonesas (One Piece, Fusion World y Gundam), leídos por la extensión de la PC
-- de Ogar desde las páginas de sets de pricecharting.com, despacio y con su navegador normal. Precio "Ungraded" en USD.
-- Fuente 'pricecharting' en prices_current / price_history; es el precio principal de la carta cuando existe.

-- Sets japoneses de PriceCharting (slug de /console/<slug>) y a qué juego nuestro van.
create table if not exists pc_sets (
  slug        text primary key,
  game_id     integer not null references games(id),
  set_id      integer,                    -- nuestro set que más empató (informativo)
  rows        integer,
  matched     integer,
  status      text,                       -- ok | empty | blocked
  found_at    timestamptz not null default now(),
  fetched_at  timestamptz
);

-- Carta de PriceCharting que empató con una nuestra (para la liga "Ver en PriceCharting" y revisar empates).
create table if not exists pc_cards (
  pc_id       integer primary key,        -- id de producto de PriceCharting
  product_id  integer not null references products(id) on delete cascade,
  slug        text not null,              -- set
  url         text not null,              -- /game/<set>/<carta>
  title       text not null,
  price       numeric(12,2),
  updated_at  timestamptz not null default now()
);
create index if not exists pc_cards_product_idx on pc_cards(product_id);
