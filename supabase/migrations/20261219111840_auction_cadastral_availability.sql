-- Resolve the verified cadastral numbers for a page of lots in one indexed read.
CREATE OR REPLACE FUNCTION public.catdai_auction_cadastral_availability(p_numbers text[])
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT COALESCE(jsonb_agg(r.cadastral_number_digits), '[]'::jsonb)
  FROM catdai_auctions.usable_cadastru_records r
  WHERE r.cadastral_number_digits = ANY(p_numbers);
$$;

REVOKE ALL ON FUNCTION public.catdai_auction_cadastral_availability(text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.catdai_auction_cadastral_availability(text[]) TO service_role;
