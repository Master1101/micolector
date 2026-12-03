-- Mensajes de la página de Ayuda (soporte sin servicio de correo): se guardan aquí y salen en el resumen semanal.
create table support_messages (
  id          bigserial primary key,
  created_at  timestamptz not null default now(),
  user_id     bigint references users(id) on delete set null,
  email       text not null,
  topic       text not null,
  message     text not null,
  status      text not null default 'nuevo' check (status in ('nuevo', 'respondido', 'cerrado'))
);
create index support_messages_created_idx on support_messages (created_at desc);
