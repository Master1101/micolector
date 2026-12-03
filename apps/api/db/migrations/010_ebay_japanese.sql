-- Ventas de eBay por idioma: 'en' (versión en inglés) y 'jp' (versión japonesa, se busca con "japanese").
-- Las cartas de Pokémon (Japón) siempre son 'jp'.
alter table ebay_sales add column lang text not null default 'en' check (lang in ('en', 'jp'));
update ebay_sales e set lang = 'jp' from products p where p.id = e.product_id and p.game_id = 85;
alter table ebay_sales drop constraint ebay_sales_pkey;
alter table ebay_sales add primary key (product_id, lang);
