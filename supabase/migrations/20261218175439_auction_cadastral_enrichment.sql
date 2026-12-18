-- Link active or superseded lots to the canonical cadastral record by exact identity.
-- A view resolves the record ID even when an interactive lookup saves the property first.
CREATE OR REPLACE VIEW catdai_auctions.usable_cadastru_records WITH (security_invoker = true) AS
  SELECT id, cadastral_number_digits
  FROM public.cadastru_records
  WHERE result_type <> 'no_data'
    AND raw_payload <> '{}'::jsonb
    AND COALESCE(raw_payload->>'location_only', 'false') <> 'true'
    AND COALESCE(raw_payload->>'incomplete', 'false') <> 'true'
    AND COALESCE(raw_payload->>'unit_list_entry', 'false') <> 'true'
    AND COALESCE(source, '') NOT IN ('geodata_wms_derived', 'geodata_wfs_building_derived', 'geodata_wfs_parcel_derived')
    AND COALESCE(raw_payload->>'source', '') NOT IN ('geodata_wms_derived', 'geodata_wfs_building_derived', 'geodata_wfs_parcel_derived');

CREATE OR REPLACE VIEW catdai_auctions.lot_cadastru_records WITH (security_invoker = true) AS
  SELECT DISTINCT l.id AS lot_id, n.number AS cadastral_number, r.id AS cadastru_record_id
  FROM catdai_auctions.lots l
  CROSS JOIN LATERAL unnest(l.cadastral_numbers) n(number)
  JOIN catdai_auctions.usable_cadastru_records r
    ON r.cadastral_number_digits = replace(n.number, '.', '');

CREATE TABLE IF NOT EXISTS catdai_auctions.cadastral_attempts (
  cadastral_number text PRIMARY KEY,
  last_attempt_at timestamptz NOT NULL DEFAULT now(),
  last_error text NOT NULL
);
ALTER TABLE catdai_auctions.cadastral_attempts ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.catdai_auction_cadastral_enrichment(
  p_action text, p_payload jsonb, p_lease uuid DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  number text := p_payload->>'number';
  record_id bigint;
BEGIN
  IF p_action = 'record' THEN
    RETURN (SELECT to_jsonb(id) FROM catdai_auctions.usable_cadastru_records
      WHERE cadastral_number_digits = replace(number, '.', ''));
  END IF;

  -- Use the same lease as document collection to prevent duplicate enrichment runs.
  PERFORM 1 FROM catdai_auctions.sync_runs WHERE lease_token=p_lease AND status='running'
    AND lease_until>clock_timestamp() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'auction lease lost' USING ERRCODE = '55000'; END IF;

  IF p_action = 'candidates' THEN
    RETURN (SELECT COALESCE(jsonb_agg(c.number ORDER BY c.last_attempt_at NULLS FIRST, c.latest DESC, c.number), '[]'::jsonb)
      FROM (
        SELECT n.number, a.last_attempt_at, max(l.publication_date) AS latest
        FROM catdai_auctions.active_lots l
        CROSS JOIN LATERAL unnest(l.cadastral_numbers) n(number)
        LEFT JOIN catdai_auctions.usable_cadastru_records r
          ON r.cadastral_number_digits = replace(n.number, '.', '')
        LEFT JOIN catdai_auctions.cadastral_attempts a ON a.cadastral_number = n.number
        WHERE r.id IS NULL
          AND (a.last_attempt_at IS NULL OR a.last_attempt_at <= now() - interval '12 hours')
          AND n.number ~ '^[0-9]{7}[.][0-9]{1,4}([.][0-9]{2}([.][0-9]{3,4})?)?$'
        GROUP BY n.number, a.last_attempt_at
        ORDER BY a.last_attempt_at NULLS FIRST, latest DESC, n.number
        LIMIT least(greatest((p_payload->>'limit')::int, 0), 1000)
      ) c);
  ELSIF p_action = 'attempt' THEN
    SELECT id INTO record_id FROM catdai_auctions.usable_cadastru_records
      WHERE cadastral_number_digits = replace(number, '.', '');
    IF record_id IS NOT NULL THEN
      DELETE FROM catdai_auctions.cadastral_attempts WHERE cadastral_number = number;
    ELSE
      INSERT INTO catdai_auctions.cadastral_attempts (cadastral_number,last_error)
      VALUES (number,COALESCE(p_payload->>'error','persistence_failed'))
      ON CONFLICT (cadastral_number) DO UPDATE SET last_attempt_at=now(), last_error=excluded.last_error;
    END IF;
    RETURN to_jsonb(record_id);
  END IF;
  RAISE EXCEPTION 'invalid cadastral enrichment action' USING ERRCODE = '22023';
END;
$$;

REVOKE ALL ON FUNCTION public.catdai_auction_cadastral_enrichment(text,jsonb,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.catdai_auction_cadastral_enrichment(text,jsonb,uuid) TO service_role;
GRANT SELECT ON catdai_auctions.usable_cadastru_records, catdai_auctions.lot_cadastru_records TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON catdai_auctions.cadastral_attempts TO service_role;
