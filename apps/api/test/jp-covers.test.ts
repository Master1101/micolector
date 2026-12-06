import { test } from "node:test";
import assert from "node:assert/strict";
import { matchCover, onePieceCover, parseCandidates } from "../src/sync/jp-covers.js";

const page = `
<li><a href="/p/1"><img src="/images/common/logo.png" alt="LOGO"></a></li>
<li><a href="/p/2"><img class="lazy" src="/x/noimage.webp" data-src="/img/fb11.png" alt="ブースターパック BRIGHTNESS OF HOPE [FB11]"></a></li>
<li><a href="/p/3"><img src="/img/ex_kmy.png" alt="ブースターパック Vol.2 鬼滅の刃"><dt>ブースターパック 鬼滅の刃 Vol.2</dt></a></li>
<li><a href="/p/4"><img src="/img/sleeve_kmy.png" alt=""><dt>オフィシャルカードスリーブ 鬼滅の刃</dt></a></li>
<li><a href="/p/5"><img src="/img/deck_kmy.png" alt=""><dt>スタートデッキ 鬼滅の刃</dt></a></li>
<li><a href="/p/6"><img src="/img/kmy.png" alt=""><dt>ブースターパック 鬼滅の刃</dt></a></li>
<li><a href="/p/7"><img src="/img/pc_nik.png" alt=""><dt>プレシャスブースターパック 勝利の女神：NIKKE</dt></a></li>
<li><a href="/p/8"><img src="/img/nik.png" alt=""><dt>ブースターパック 勝利の女神：NIKKE</dt></a></li>
<li><a href="/p/9"><img src="/img/ex_mmm.png" alt=""><dt>ブースターパック 魔法少女まどか☆マギカ Magia Exedra</dt></a></li>
<li><a href="/p/10"><img src="/img/mmm.png" alt=""><dt>ブースターパック 魔法少女まどか☆マギカ</dt></a></li>`;
const c = parseCandidates(page, "https://example.com/products/");
const file = (s: string) => matchCover(s, c)?.replace("https://example.com", "") ?? null;

test("toma las fotos de producto y salta logos y relleno", () => {
  assert.equal(c.length, 9);
  assert.equal(c[0].image, "https://example.com/img/fb11.png");
});

test("encuentra la portada por código", () => {
  assert.equal(file("ブースターパック　BRIGHTNESS OF HOPE [FB11]"), "/img/fb11.png");
});

test("por nombre en japonés: tipo, volumen y sin fundas", () => {
  assert.equal(file("鬼滅の刃 【UA05BT】"), "/img/kmy.png");
  assert.equal(file("鬼滅の刃 【UA05ST】"), "/img/deck_kmy.png");
  assert.equal(file("鬼滅の刃 Vol.2 【EX05BT】"), "/img/ex_kmy.png");
  assert.equal(file("勝利の女神：NIKKE 【UA18BT】"), "/img/nik.png");
  assert.equal(file("勝利の女神：NIKKE【PC02BT】"), "/img/pc_nik.png");
  assert.equal(file("魔法少女まどか☆マギカ 【UA31BT】"), "/img/mmm.png");
  assert.equal(file("魔法少女まどか☆マギカ Magia Exedra【EX16BT】"), "/img/ex_mmm.png");
});

test("promos y series sin producto se quedan sin portada", () => {
  assert.equal(file("プロモーションカード"), null);
  assert.equal(file("限定商品収録カード"), null);
  assert.equal(file("ブースターパック 神の支配【OP-18】"), null);
});

test("One Piece: foto del producto en su página, o la de las páginas viejas", () => {
  const html = `<img src="/a/mv.webp" alt=""><img src="/onepiececg/x/img_item01.webp" alt="『ブースターパック 神の支配【OP-18】』のパック画像">`;
  assert.equal(onePieceCover(html, "/products/op18.html"), "https://www.onepiece-cardgame.com/onepiececg/x/img_item01.webp");
  assert.equal(onePieceCover("<p></p>", "/products/boosters/op01.php"), "https://www.onepiece-cardgame.com/images/products/boosters/op01/img_thumbnail.png");
});
