-- Cartas sin ventas: si TCGplayer no tiene precio de mercado (market) pero sí listados, se muestra el
-- listado más barato (low) marcado como "listado" para que la app lo enseñe con un aviso.
alter table products add column if not exists main_listed boolean not null default false;

update products p set main_sub_type = x.sub_type, main_market = x.price, main_change_pct = null, main_listed = true
from (
  select distinct on (product_id) product_id, sub_type, low as price
  from prices_current where source = 'tcgplayer' and low is not null
  order by product_id, (sub_type = 'Normal') desc, low desc
) x
where p.id = x.product_id and p.main_market is null;
