-- Cuentas de usuario (correo y contraseña), sesiones y portafolio.
-- La contraseña se guarda solo como hash scrypt; la sesión, solo como hash SHA-256 del token.

create table users (
  id            bigserial primary key,
  email         text not null,
  name          text,
  password_hash text not null,
  created_at    timestamptz not null default now()
);
create unique index users_email_idx on users (lower(email));

create table sessions (
  token_hash  text primary key,
  user_id     bigint not null references users(id) on delete cascade,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null
);
create index sessions_user_idx on sessions (user_id);

-- Una fila por producto y variante; la cantidad suma si se vuelve a agregar.
create table portfolio_items (
  id          bigserial primary key,
  user_id     bigint not null references users(id) on delete cascade,
  product_id  integer not null references products(id) on delete cascade,
  sub_type    text not null,
  quantity    integer not null default 1 check (quantity > 0 and quantity <= 9999),
  added_at    timestamptz not null default now(),
  unique (user_id, product_id, sub_type)
);
create index portfolio_items_user_idx on portfolio_items (user_id);
