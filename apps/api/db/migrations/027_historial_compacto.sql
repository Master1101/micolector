-- Historial de precios más chico (la base gratis de Neon es de 1 GB y el historial crecía ~60 MB por semana):
--   1. Ya no se guardan low/mid por semana: la app solo grafica el precio de mercado.
--   2. Lo de más de 26 semanas queda en un punto por mes (el primer lunes), igual que hace
--      compactHistory() (src/sync/history.ts) al final de cada sync.
alter table price_history drop column if exists low, drop column if exists mid;

delete from price_history
where week < current_date - 182
  and extract(day from week) > 7;
