-- One Piece (Japón): sets y cartas de la lista oficial japonesa (onepiece-cardgame.com), con nombres en inglés de la
-- lista oficial de Asia (asia-en.onepiece-cardgame.com) y foto japonesa. No viene de TCGplayer: no tiene precio de
-- TCGplayer; su precio es el de las ventas de eBay de la versión japonesa.
-- Ids propios para no chocar con TCGplayer: juego 1068, sets 1400000000 + serie oficial, cartas desde 1500000000.
insert into games (id, name, display_name, enabled)
values (1068, 'One Piece Japan', 'One Piece (Japón)', true)
on conflict (id) do nothing;

create sequence if not exists jp_product_ids start 1500000000;

-- Carta oficial (OP18-001, OP18-001_p1...) -> nuestro producto.
create table if not exists jp_products (
  source      text not null,          -- 'onepiece'
  card_key    text not null,          -- id oficial de la carta, con su versión (_p1, _p2...)
  product_id  integer not null unique,
  primary key (source, card_key)
);

