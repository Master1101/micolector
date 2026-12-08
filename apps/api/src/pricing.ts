import { pool } from "./db.js";

type Candidate = { source: string; price: number | null; updated_at: string | null; latest_sale: string | null };

const sourceLabel = (s: string) => s === "pricecharting" ? "PriceCharting" : s === "ebay" ? "eBay" : s === "tcgplayer" ? "TCGplayer" : s;

/** Registra una observación sin destruir la de otra fuente. */
export async function observePrice(input: {
  productId: number; subType: string; source: string; price: number; lang?: string;
  saleDate?: string | null; evidenceUrl?: string | null; evidence?: unknown;
}) {
  await pool.query(
    `insert into price_observations(product_id, sub_type, source, lang, price, sale_date, evidence_url, evidence)
     values ($1,$2,$3,$4,$5,$6,$7,$8::jsonb)`,
    [input.productId, input.subType, input.source, input.lang ?? null, input.price,
      input.saleDate ?? null, input.evidenceUrl ?? null, JSON.stringify(input.evidence ?? {})],
  );
}

/**
 * Selecciona el precio visible y deja una explicación auditable.
 * Inglés raw queda en TCGplayer; japonés raw y PSA parten de PriceCharting
 * y eBay solo lo reemplaza si su venta válida es más reciente.
 */
export async function selectWinningPrice(productId: number, subType: string, lang: "en" | "jp" | null = null) {
  const { rows } = await pool.query<Candidate>(
    `select pc.source, pc.market::float8 as price, pc.updated_at,
            (select max(o.sale_date) from price_observations o where o.product_id = pc.product_id and o.sub_type = pc.sub_type and o.source = pc.source) as latest_sale
       from prices_current pc where pc.product_id = $1 and pc.sub_type = $2 and pc.market is not null
       order by pc.source`, [productId, subType],
  );
  const candidates = rows.map((r) => ({ ...r, source: r.source, price: r.price == null ? null : Number(r.price) }));
  if (!candidates.length) return null;
  const by = (s: string) => candidates.find((x) => x.source === s);
  const pc = by("pricecharting"), ebay = by("ebay"), tcg = by("tcgplayer");
  let winner = tcg ?? pc ?? ebay ?? candidates[0];
  let reason = `Único precio disponible de ${sourceLabel(winner.source)}.`;
  if (subType === "Normal" && lang === "en") {
    winner = tcg ?? winner;
    reason = tcg ? "Inglés raw usa siempre TCGplayer." : reason;
  } else if (pc && ebay) {
    const pcDate = pc.latest_sale ?? pc.updated_at;
    const ebayDate = ebay.latest_sale ?? ebay.updated_at;
    if (ebayDate && pcDate && new Date(ebayDate).getTime() > new Date(pcDate).getTime()) {
      winner = ebay;
      reason = `eBay reemplazó a PriceCharting porque su dato es más reciente (${String(ebayDate).slice(0, 10)}).`;
    } else {
      winner = pc;
      reason = "PriceCharting permanece como base porque eBay no tiene un dato más reciente.";
    }
  } else if (pc) {
    winner = pc;
    reason = "PriceCharting es la base y no hay una venta eBay más reciente válida.";
  }
  await pool.query(
    `insert into price_decisions(product_id, sub_type, winner_source, winner_price, winner_date, reason, candidates, decided_at)
     values ($1,$2,$3,$4,$5,$6,$7::jsonb,now())
     on conflict (product_id, sub_type) do update set winner_source=excluded.winner_source,
       winner_price=excluded.winner_price, winner_date=excluded.winner_date, reason=excluded.reason,
       candidates=excluded.candidates, decided_at=now()`,
    [productId, subType, winner.source, winner.price, winner.latest_sale ?? (winner.updated_at ? String(winner.updated_at).slice(0, 10) : null),
      reason, JSON.stringify(candidates)],
  );
  return { product_id: productId, sub_type: subType, winner_source: winner.source, winner_price: winner.price,
    winner_date: winner.latest_sale ?? winner.updated_at, reason, candidates };
}

export async function getPricingDecision(productId: number) {
  const { rows } = await pool.query(
    `select product_id, sub_type, winner_source, winner_price, winner_date, reason, candidates, decided_at
       from price_decisions where product_id = $1 order by sub_type`, [productId],
  );
  return rows;
}

export async function refreshMainFromDecision(productId: number) {
  const { rows } = await pool.query<{ winner_source: string; winner_price: number; reason: string }>(
    `select winner_source, winner_price::float8 as winner_price, reason from price_decisions
      where product_id = $1 and sub_type = 'Normal' limit 1`, [productId],
  );
  const d = rows[0];
  if (!d) return;
  await pool.query(
    `update products set main_sub_type = 'Normal', main_market = $2, main_change_pct = null, main_listed = false where id = $1`,
    [productId, d.winner_price],
  );
}

export async function recordPricingError(source: string, stage: string, message: string, productId?: number, detail?: unknown) {
  await pool.query(
    `insert into pricing_errors(product_id, source, stage, message, detail) values ($1,$2,$3,$4,$5::jsonb)`,
    [productId ?? null, source, stage, message.slice(0, 500), JSON.stringify(detail ?? {})],
  );
}
