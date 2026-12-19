CREATE OR REPLACE FUNCTION public.telegram_weekly_stats(p_city text DEFAULT 'Chișinău')
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
WITH active_listings AS MATERIALIZED (
  SELECT id, first_seen_at, price_per_m2, building_type, district
    FROM listing
   WHERE is_active AND price_per_m2 > 0
     AND telegram_listing_city_matches(p_city, city, district)
),
current_stats AS (
  SELECT GREATEST(now() - interval '7 days', min(first_seen_at)) AS cutoff,
         percentile_cont(0.5) WITHIN GROUP (ORDER BY price_per_m2)::numeric AS current_median,
         count(*)::int AS total_active,
         (percentile_cont(0.5) WITHIN GROUP (ORDER BY price_per_m2)
           FILTER (WHERE building_type = 'Construcţii noi'))::numeric AS median_bt_new,
         (percentile_cont(0.5) WITHIN GROUP (ORDER BY price_per_m2)
           FILTER (WHERE building_type = 'Secundar'))::numeric AS median_bt_sec
    FROM active_listings
),
prior_history AS MATERIALIZED (
  SELECT DISTINCT ON (ph.listing_id)
         ph.listing_id, ph.price_per_m2, ph.price_amount
    FROM listing_price_history ph
    CROSS JOIN current_stats s
   WHERE ph.observed_at <= s.cutoff
   ORDER BY ph.listing_id, ph.observed_at DESC
),
previous_stats AS (
  SELECT percentile_cont(0.5) WITHIN GROUP (
           ORDER BY coalesce(ph.price_per_m2,
             CASE WHEN l.first_seen_at <= s.cutoff THEN l.price_per_m2 END)
         )::numeric AS prev_median
    FROM active_listings l
    CROSS JOIN current_stats s
    LEFT JOIN prior_history ph ON ph.listing_id = l.id
),
latest_in_window AS (
  SELECT DISTINCT ON (ph.listing_id)
         ph.listing_id, ph.price_amount AS new_price
    FROM listing_price_history ph
    JOIN listing l ON l.id = ph.listing_id
     AND telegram_listing_city_matches(p_city, l.city, l.district)
    CROSS JOIN current_stats s
   WHERE ph.observed_at >= s.cutoff
   ORDER BY ph.listing_id, ph.observed_at DESC
),
changes AS (
  SELECT (lw.new_price - ph.price_amount) / ph.price_amount * 100 AS pct
    FROM latest_in_window lw
    JOIN prior_history ph ON ph.listing_id = lw.listing_id
   WHERE ph.price_amount > 0
),
change_stats AS (
  SELECT count(*) FILTER (WHERE pct < 0) AS drop_count,
         coalesce(round((avg(pct) FILTER (WHERE pct < 0))::numeric, 1), 0) AS drop_avg_pct,
         count(*) FILTER (WHERE pct > 0) AS inc_count,
         coalesce(round((avg(pct) FILTER (WHERE pct > 0))::numeric, 1), 0) AS inc_avg_pct
    FROM changes
),
district_stats AS (
  SELECT coalesce(jsonb_agg(
           jsonb_build_object('name', d.district, 'median_ppm', d.med)
           ORDER BY d.med DESC
         ), '[]'::jsonb) AS districts
    FROM (
      SELECT district,
             round((percentile_cont(0.5) WITHIN GROUP (ORDER BY price_per_m2))::numeric, 0) AS med
        FROM active_listings
       WHERE district IS NOT NULL
       GROUP BY district
      HAVING count(*) >= 3
    ) d
)
SELECT jsonb_build_object(
  'has_data', s.current_median IS NOT NULL,
  'has_history', p.prev_median IS NOT NULL,
  'median', jsonb_build_object(
    'value', round(s.current_median, 0),
    'change_percent', CASE WHEN p.prev_median > 0
      THEN round((s.current_median - p.prev_median) / p.prev_median * 100, 1)
      ELSE NULL END
  ),
  'price_drops', jsonb_build_object(
    'pct', CASE WHEN s.total_active > 0
      THEN round(c.drop_count::numeric / s.total_active * 100, 1) ELSE 0 END,
    'avg_percent', c.drop_avg_pct
  ),
  'price_increases', jsonb_build_object(
    'pct', CASE WHEN s.total_active > 0
      THEN round(c.inc_count::numeric / s.total_active * 100, 1) ELSE 0 END,
    'avg_percent', c.inc_avg_pct
  ),
  'districts', d.districts,
  'bloc_nou', jsonb_build_object('median_ppm', round(s.median_bt_new, 0)),
  'secundar', jsonb_build_object('median_ppm', round(s.median_bt_sec, 0))
) AS result
FROM current_stats s
CROSS JOIN previous_stats p
CROSS JOIN change_stats c
CROSS JOIN district_stats d;
$$;
