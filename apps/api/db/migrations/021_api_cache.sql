-- Respuestas ya calculadas de la API pública que solo cambian con la sincronización o un precio nuevo
-- (lista de juegos, Explorar, sets de un juego, filtros). Contarlas en cada visita tardaba hasta 1.5 s.
-- Se borra entera cada vez que cambian precios o estadísticas (refreshMainPrices / refreshExploreStats).
create table if not exists api_cache (
  key         text primary key,
  body        jsonb not null,
  created_at  timestamptz not null default now()
);
