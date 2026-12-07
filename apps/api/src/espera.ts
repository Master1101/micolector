// Lista de espera para la extensión de la PC de Ogar (pestaña "Lista de espera" de su página de registro):
// qué cartas se pidieron bajo demanda (portafolios y fichas abiertas) y qué les falta (eBay y PriceCharting), más los
// conteos de lo que sigue en cada fila. Solo lee: no mete nada a las filas (pickQueue sí rellena, por eso no se usa aquí).
import { pool } from "./db.js";
import { STALE_DAYS } from "./ebay.js";
import { PC_CARD_DAYS, PC_CARD_DAYS_PORTFOLIO, pcCardQueue, pcQueue } from "./pricecharting.js";

export interface WaitCard {
  product_id: number; name: string; number: string | null; set_name: string; game: string;
  /** portafolio | abierta (alguien abrió su ficha en los últimos 60 días). */
  why: "portafolio" | "abierta";
  asked_at: string | null;
  /** Grados que eBay aún debe buscar ('' = suelta). */
  ebay: string[];
  /** pendiente = ya tiene su carta de PriceCharting y falta leer su PSA; al-dia; sin-set = su set de PriceCharting aún no se lee. */
  pc: "pendiente" | "al-dia" | "sin-set";
  pc_at: string | null;
}

const EBAY_DUE = `(e.fetched_at is null or e.fetched_at < now() - ($1::int * interval '1 day')
  or (e.status in ('error','blocked') and e.fetched_at < now() - interval '6 hours'))`;

export async function waitlist(limit = 300) {
  const { rows: cards } = await pool.query<WaitCard>(
    `with d as (
       select p.id, bool_or(src = 0) as in_portfolio, max(asked) as asked_at from (
         select product_id as id, 0 as src, null::timestamptz as asked from portfolio_items
         union all
         select product_id, 1, requested_at from ebay_sales where priority <= 1 and requested_at > now() - interval '60 days'
       ) x join products p on p.id = x.id where p.is_card group by p.id
     )
     select p.id as product_id, p.name, p.number, s.name as set_name, g.name as game,
            case when d.in_portfolio then 'portafolio' else 'abierta' end as why, d.asked_at::text as asked_at,
            coalesce((select array_agg(e.grade order by e.grade) from ebay_sales e where e.product_id = p.id and ${EBAY_DUE}), '{}') as ebay,
            case when pc.product_id is null then 'sin-set'
                 when pc.graded_at is null or (pc.grade_status = 'blocked' and pc.graded_at < now() - interval '1 day')
                   or pc.graded_at < now() - (case when d.in_portfolio then $2::int else $3::int end) * interval '1 day'
                   or d.asked_at > pc.graded_at then 'pendiente'
                 else 'al-dia' end as pc,
            pc.graded_at::text as pc_at
     from d join products p on p.id = d.id join sets s on s.id = p.set_id join games g on g.id = p.game_id
     left join lateral (select product_id, graded_at, grade_status from pc_cards where product_id = p.id order by updated_at desc limit 1) pc on true
     order by d.in_portfolio desc, d.asked_at desc nulls last, p.id
     limit $4`,
    [STALE_DAYS, PC_CARD_DAYS_PORTFOLIO, PC_CARD_DAYS, limit],
  );
  // eBay: lo que ya está en su fila y toca buscar, por grado y si es bajo demanda (portafolio / abierta) o relleno.
  const { rows: eb } = await pool.query<{ grade: string; demand: boolean; n: number }>(
    `select e.grade, e.priority <= 1 as demand, count(*)::int as n from ebay_sales e where ${EBAY_DUE} group by 1, 2`, [STALE_DAYS]);
  const sets = await pcQueue(300);
  const pcCards = await pcCardQueue(300);
  const count = <T>(xs: T[], f: (x: T) => string) => xs.reduce<Record<string, number>>((a, x) => ((a[f(x)] = (a[f(x)] ?? 0) + 1), a), {});
  return {
    at: new Date().toISOString(),
    cards,
    ebay: eb,
    pcSets: { total: sets.sets.length, capped: sets.sets.length >= 300, byWhy: count(sets.sets, (s) => sets.info[s].why), next: sets.sets.slice(0, 40).map((slug) => ({ slug, ...sets.info[slug] })) },
    pcCards: { total: pcCards.length, capped: pcCards.length >= 300, byWhy: count(pcCards, (c) => c.why ?? "popularidad"),
      next: pcCards.slice(0, 40).map(({ pc_id, product_id, name, set_name, game, why }) => ({ pc_id, product_id, name, set_name, game, why })) },
  };
}
