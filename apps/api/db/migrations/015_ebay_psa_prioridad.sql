-- Ventas de eBay de cartas certificadas PSA: grade 'psa10', 'psa9'... ('' = sin certificar).
-- priority ordena la fila: 0 = está en un portafolio, 1 = alguien abrió la ficha, 2 = relleno (japonesas raras).
alter table ebay_sales add column grade text not null default '' check (grade = '' or grade ~ '^psa([1-9]|10)$');
alter table ebay_sales add column priority smallint not null default 1;
alter table ebay_sales drop constraint ebay_sales_pkey;
alter table ebay_sales add primary key (product_id, lang, grade);
drop index if exists ebay_sales_queue;
create index ebay_sales_queue on ebay_sales (priority, fetched_at nulls first, requested_at desc);
