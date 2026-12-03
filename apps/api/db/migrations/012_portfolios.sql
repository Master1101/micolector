-- Varios portafolios por usuario. Lo que ya había pasa, sin perder nada, a un portafolio por usuario:
-- el del usuario 1 (Ogar, importado de su "MAIN" de Collectr) se llama MAIN; los demás, "Mi portafolio".

-- Respaldo tal cual de las cartas guardadas antes de cambiar la tabla (se puede borrar cuando todo esté bien).
create table if not exists portfolio_items_respaldo_012 as select * from portfolio_items;

create table portfolios (
  id          bigserial primary key,
  user_id     bigint not null references users(id) on delete cascade,
  name        text not null check (length(name) between 1 and 40),
  created_at  timestamptz not null default now()
);
create unique index portfolios_user_name_idx on portfolios (user_id, lower(name));
create index portfolios_user_idx on portfolios (user_id);

-- Todos los usuarios empiezan con un portafolio.
insert into portfolios (user_id, name)
select u.id, case when u.id = 1 then 'MAIN' else 'Mi portafolio' end from users u;

alter table portfolio_items add column portfolio_id bigint references portfolios(id) on delete cascade;
update portfolio_items pi set portfolio_id = p.id from portfolios p where p.user_id = pi.user_id;
alter table portfolio_items alter column portfolio_id set not null;

-- La misma carta puede estar en dos portafolios; dentro de uno, una fila por producto y variante.
alter table portfolio_items drop constraint portfolio_items_user_id_product_id_sub_type_key;
alter table portfolio_items add constraint portfolio_items_portfolio_product_sub_key unique (portfolio_id, product_id, sub_type);
create index portfolio_items_portfolio_idx on portfolio_items (portfolio_id);
