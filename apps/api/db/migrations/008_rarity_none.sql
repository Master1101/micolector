-- Rareza "None" de algunos juegos se muestra vacía (el sync ya la normaliza para productos nuevos).
update products set rarity = null where rarity ~* '^(none|n/a|-)$';
