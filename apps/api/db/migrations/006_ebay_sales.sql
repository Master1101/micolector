-- Últimas ventas en eBay por producto. No se consulta eBay al abrir una ficha: la ficha solo pide la carta
-- (requested_at) y un trabajo programado la consulta despacio, con interruptor (variable EBAY_ENABLED del repo).
create table ebay_sales (
  product_id    integer primary key references products(id) on delete cascade,
  query         text,
  status        text not null default 'pending',   -- pending | ok | none | blocked | error
  avg_price     numeric(12,2),
  sales         jsonb not null default '[]'::jsonb, -- [{price, date, title}] más recientes primero
  requested_at  timestamptz not null default now(),
  fetched_at    timestamptz
);
create index ebay_sales_queue on ebay_sales (fetched_at nulls first, requested_at desc);
