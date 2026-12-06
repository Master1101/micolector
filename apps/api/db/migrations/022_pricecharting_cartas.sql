-- PriceCharting por carta: la extensión abre la página de cada carta empatada (pc_cards) y trae PSA 10 y PSA 9 con sus
-- últimas ventas. Ahora también se empatan sets en inglés (solo para tener la liga de cada carta; el precio suelto en
-- inglés sigue siendo TCGplayer).
alter table pc_cards add column if not exists graded_at timestamptz;   -- última vez que se leyó la página de la carta
alter table pc_cards add column if not exists grade_status text;       -- ok | none | blocked
create index if not exists pc_cards_graded_idx on pc_cards (graded_at nulls first);
