-- Portada de los sets japoneses oficiales: la foto del producto (sobre, caja o deck) del sitio oficial.
-- La llena npm run portadas-jp (al publicar y en el sync semanal). Sin portada, la app enseña 3 cartas del set.
alter table sets add column if not exists cover_url text;
