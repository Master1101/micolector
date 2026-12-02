-- Cambio de precio semanal y precio principal en products, para filtrar y ordenar rápido.

alter table prices_current
  add column market_prev numeric(12,2), -- precio de mercado de la sincronización anterior (≈ semana pasada)
  add column change_pct numeric(10,2) generated always as (
    case when market_prev > 0 and market is not null then round((market - market_prev) / market_prev * 100, 2) end
  ) stored;

-- Precio principal (la variante que mostramos en listas) copiado a products al final de cada sincronización.
alter table products
  add column main_sub_type   text,
  add column main_market     numeric(12,2),
  add column main_change_pct numeric(10,2);

create index products_game_market_idx on products (game_id, main_market desc nulls last);
create index products_market_idx on products (main_market desc nulls last);
create index products_game_change_idx on products (game_id, main_change_pct) where main_change_pct is not null;
create index products_rarity_idx on products (game_id, rarity);

-- El historial solo guarda cartas de US$1 o más: las de centavos no necesitan gráfica y ocupan 60% del espacio.
delete from price_history where market is null or market < 1;
