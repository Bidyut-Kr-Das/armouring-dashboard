// Company interest per item schedule (Puja, 15-Dec-26): which schedules yield the most profit and load the plant least, as one colour
// code used on the item-schedule tiles and on the quotation follow-up (prospective dockets).
//
// - Profit: the purchase-enquiry value of the last year at today's price list price (lib/tender/schedule-tiles.ts) times the margin in
//   that price, VA / (100 + VA), where VA % is the price list's proposed VA % of each line's ERP item. Ranked across schedules:
//   top third "High", middle third "Medium", the rest "Low".
// - Load: Club & Run (Kharagpur production plan, kgp_orders) open finishing balance km of the schedule's orders, divided by the plant's
//   slowest cable-km step (machine_speeds km/day summed per step; core-km steps left out) = days of work already booked.
//   Up to 15 days "Low", up to 45 "Medium", more "High". A schedule with no order in Club & Run is "Capacity not recorded": it is not
//   made at Kharagpur or not yet in the plan, so its load is not known.
// - Fit: "Best fit" = High or Medium profit with Low load; "Good fit" = High profit with Medium load, Medium with Medium, or Low
//   profit with Low load; else "Low fit". Without load: "Capacity not recorded".
import { scheduleLinesSql } from "./schedule-tiles.ts";

export type Fit = "Best fit" | "Good fit" | "Low fit" | "Capacity not recorded";
export const FIT_TONES = { "Best fit": "good", "Good fit": "warning", "Low fit": "critical", "Capacity not recorded": "neutral" } as const;
export const FIT_NOTE =
  "Colour = company interest. Profit: last year's purchase-enquiry value at today's price list price x the margin in it (VA / (100 + VA)), " +
  "ranked: top third High. Load: Club & Run open finishing km of the schedule / the Kharagpur plant's slowest step km per day = days booked " +
  "(up to 15 Low, up to 45 Medium). Best fit = High or Medium profit with Low load. Good fit = High profit with Medium load, Medium with " +
  "Medium, or Low profit with Low load. Capacity not recorded = no Club & Run order of that schedule (not made at Kharagpur or not in the plan).";

const num = (s: string) => `NULLIF(regexp_replace(coalesce(${s}, ''), '[^0-9.]', '', 'g'), '')::numeric`;

/** One row per schedule: profit, profitTier, openKm, loadDays, loadTier, fit. `today` is SQL text. */
export const scheduleFitSql = (today: string) => `
  WITH pl AS (
    SELECT upper(btrim(data->>'Item Code')) AS code, upper(btrim(data->>'Item Name')) AS name, nullif(btrim(data->>'Item Level 3 Name'), '') AS level3,
           (SELECT ${num("v")} FROM jsonb_each_text(data) j(k, v) WHERE k ~* 'propos' ORDER BY k LIMIT 1) AS va
      FROM sheet_snapshot WHERE sheet_key = 'CIRCULARS' AND tab_name = 'price list' AND btrim(coalesce(data->>'Item Code', '')) <> ''),
  lines AS (${scheduleLinesSql(today)}),
  profit AS (
    SELECT l.schedule, sum(l.value * coalesce(pl.va, 0) / (100 + coalesce(pl.va, 0)))::float8 AS profit
      FROM lines l LEFT JOIN pl ON pl.code = upper(btrim(split_part(l.item, '@', 2))) GROUP BY l.schedule),
  cap AS (
    SELECT min(km) AS km_per_day FROM (SELECT stage, sum(km_per_day) AS km FROM machine_speeds
      WHERE stage IS NOT NULL AND stage !~* '(insul|conduct|core)' GROUP BY stage) s WHERE km > 0),
  club AS (
    SELECT pl.level3 AS schedule, sum(coalesce(o.finish_bal_km, 0))::float8 AS open_km
      FROM kgp_orders o JOIN (SELECT DISTINCT ON (name) name, level3 FROM pl WHERE level3 IS NOT NULL ORDER BY name) pl ON pl.name = upper(btrim(o.cable))
     WHERE NOT coalesce(o.on_hold, false) GROUP BY pl.level3),
  s AS (
    SELECT coalesce(p.schedule, c.schedule) AS schedule, coalesce(p.profit, 0) AS profit, c.open_km,
           CASE WHEN c.schedule IS NOT NULL AND (SELECT km_per_day FROM cap) > 0 THEN round((c.open_km / (SELECT km_per_day FROM cap))::numeric, 1)::float8 END AS load_days
      FROM profit p FULL JOIN club c ON c.schedule = p.schedule),
  t AS (
    SELECT *, CASE WHEN profit <= 0 THEN 'Low' WHEN ntile(3) OVER (ORDER BY profit DESC) = 1 THEN 'High' WHEN ntile(3) OVER (ORDER BY profit DESC) = 2 THEN 'Medium' ELSE 'Low' END AS profit_tier,
           CASE WHEN load_days IS NULL THEN NULL WHEN load_days <= 15 THEN 'Low' WHEN load_days <= 45 THEN 'Medium' ELSE 'High' END AS load_tier
      FROM s)
  SELECT schedule, profit, profit_tier AS "profitTier", open_km AS "openKm", load_days AS "loadDays", load_tier AS "loadTier",
         CASE WHEN load_tier IS NULL THEN 'Capacity not recorded'
              WHEN profit_tier IN ('High', 'Medium') AND load_tier = 'Low' THEN 'Best fit'
              WHEN (profit_tier = 'High' AND load_tier = 'Medium') OR (profit_tier = 'Medium' AND load_tier = 'Medium') OR (profit_tier = 'Low' AND load_tier = 'Low') THEN 'Good fit'
              ELSE 'Low fit' END AS fit
    FROM t`;

/** Docket-level fit for the follow-up: the best fit among the docket's lines' schedules (any enquiry type). */
export const docketFitSql = (today: string) => `
  WITH f AS (${scheduleFitSql(today)}),
  pl AS (SELECT DISTINCT ON (upper(btrim(data->>'Item Code'))) upper(btrim(data->>'Item Code')) AS code, nullif(btrim(data->>'Item Level 3 Name'), '') AS level3
           FROM sheet_snapshot WHERE sheet_key = 'CIRCULARS' AND tab_name = 'price list' AND btrim(coalesce(data->>'Item Code', '')) <> '' ORDER BY 1, row_no),
  ds AS (SELECT DISTINCT i.docket_no, coalesce(nullif(btrim(i.item_schedule), ''), pl.level3) AS schedule
           FROM enquiry_item i LEFT JOIN pl ON pl.code = upper(btrim(split_part(i.propose_erp_item, '@', 2))) WHERE i.deleted_at IS NULL)
  SELECT DISTINCT ON (ds.docket_no) ds.docket_no, f.fit, f.schedule
    FROM ds JOIN f ON f.schedule = ds.schedule
   ORDER BY ds.docket_no, CASE f.fit WHEN 'Best fit' THEN 1 WHEN 'Good fit' THEN 2 WHEN 'Low fit' THEN 3 ELSE 4 END`;
