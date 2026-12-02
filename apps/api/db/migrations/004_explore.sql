-- Estadísticas para la sección Explorar. Se recalculan al final de cada sincronización.

-- Rendimiento y riesgo de cada carta (variante principal) con el historial de las últimas 9 semanas.
create table card_stats (
  product_id  integer primary key references products(id) on delete cascade,
  game_id     integer not null,
  market      numeric(12,2) not null,
  ret_1w      numeric(10,2),   -- % de cambio en 1 semana
  ret_4w      numeric(10,2),   -- % en 4 semanas
  ret_8w      numeric(10,2),   -- % en 8 semanas
  vol         numeric(10,2),   -- volatilidad: desviación estándar de los cambios semanales, en %
  avg_8w      numeric(12,2),   -- promedio de las últimas semanas
  vs_avg      numeric(10,2),   -- % del precio actual contra su promedio (negativo = debajo)
  weeks       integer not null,
  spark       numeric(12,2)[] not null -- precios semanales para la mini gráfica
);
create index card_stats_game_idx on card_stats (game_id);

-- Índice de mercado encadenado por juego (game_id 0 = todos): base 100 en la primera semana.
create table market_index (
  game_id  integer not null,
  week     date not null,
  value    numeric(12,2) not null,
  cards    integer not null,
  primary key (game_id, week)
);

-- Valor total de cada set (suma de sus cartas) y su cambio semanal.
create table set_stats (
  set_id      integer primary key references sets(id) on delete cascade,
  game_id     integer not null,
  value       numeric(14,2) not null,
  value_prev  numeric(14,2),
  change_pct  numeric(10,2),
  cards       integer not null,
  top_product integer
);
create index set_stats_game_idx on set_stats (game_id);

-- Tipo de cambio para mostrar precios en pesos.
create table fx_rates (
  currency    text primary key,
  rate        numeric(12,4) not null, -- unidades por 1 USD
  updated_at  timestamptz not null default now()
);
