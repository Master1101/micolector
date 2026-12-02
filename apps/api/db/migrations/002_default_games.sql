-- Juegos que se sincronizan por defecto (TCGs de cartas, sin accesorios ni miniaturas).
-- Se insertan como "pendientes"; la sincronización completa sus nombres reales.
insert into games (id, name, display_name, enabled) values
  (1,  'Magic', 'Magic: The Gathering', true),
  (2,  'YuGiOh', 'Yu-Gi-Oh!', true),
  (3,  'Pokemon', 'Pokémon', true),
  (85, 'Pokemon Japan', 'Pokémon (Japón)', true),
  (68, 'One Piece Card Game', 'One Piece Card Game', true),
  (71, 'Lorcana TCG', 'Disney Lorcana', true),
  (63, 'Digimon Card Game', 'Digimon Card Game', true),
  (80, 'Dragon Ball Super Fusion World', 'Dragon Ball Super Fusion World', true),
  (27, 'Dragon Ball Super CCG', 'Dragon Ball Super CCG', true),
  (62, 'Flesh & Blood TCG', 'Flesh and Blood', true),
  (79, 'Star Wars Unlimited', 'Star Wars Unlimited', true),
  (89, 'Riftbound League of Legends Trading Card Game', 'Riftbound', true),
  (86, 'Gundam Card Game', 'Gundam Card Game', true),
  (81, 'Union Arena', 'Union Arena', true),
  (24, 'Final Fantasy TCG', 'Final Fantasy TCG', true),
  (20, 'Weiss Schwarz', 'Weiss Schwarz', true),
  (16, 'Cardfight Vanguard', 'Cardfight!! Vanguard', true),
  (73, 'Shadowverse Evolve', 'Shadowverse Evolve', true),
  (77, 'Sorcery Contested Realm', 'Sorcery: Contested Realm', true),
  (17, 'Force of Will', 'Force of Will', true)
on conflict (id) do nothing;
