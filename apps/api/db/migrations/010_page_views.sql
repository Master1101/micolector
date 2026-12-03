-- Analítica propia y anónima: visitas por día y por tipo de página. Sin IP, sin usuario, sin cookies.
create table if not exists page_views (
  day   date not null,
  route text not null,
  views integer not null default 0,
  primary key (day, route)
);
