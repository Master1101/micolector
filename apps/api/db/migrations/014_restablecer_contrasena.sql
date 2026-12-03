-- Links para restablecer la contraseña (válidos 24 h, un solo uso). Mientras no haya servicio de correo,
-- el link se genera en GitHub Actions ("Restablecer contraseña") y se manda a mano desde tu correo.
create table password_resets (
  token_hash  text primary key,
  user_id     bigint not null references users(id) on delete cascade,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  used_at     timestamptz
);
create index password_resets_user_idx on password_resets (user_id);
