-- Relleno de eBay por grado (Ogar, 6 dic): PSA 10 de todos los juegos primero, luego PSA 9, al final sueltas.
-- Las filas de relleno que ya estaban (prioridad 2 para todo) se reacomodan; portafolios (0) y fichas abiertas (1) igual.
update ebay_sales set priority = case grade when 'psa10' then 2 when '' then 4 else 3 end where priority >= 2;
