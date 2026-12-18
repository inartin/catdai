-- Advance the auction cache revision in the same transaction as an index change.
CREATE TABLE IF NOT EXISTS catdai_auctions.cache_revision (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  revision bigint NOT NULL DEFAULT 0
);
INSERT INTO catdai_auctions.cache_revision DEFAULT VALUES ON CONFLICT DO NOTHING;
ALTER TABLE catdai_auctions.cache_revision ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION catdai_auctions.advance_cache_revision()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  UPDATE catdai_auctions.cache_revision SET revision = revision + 1 WHERE singleton;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS auction_lots_cache_revision ON catdai_auctions.lots;
CREATE TRIGGER auction_lots_cache_revision
AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON catdai_auctions.lots
FOR EACH STATEMENT EXECUTE FUNCTION catdai_auctions.advance_cache_revision();

DROP TRIGGER IF EXISTS auction_documents_cache_revision ON catdai_auctions.documents;
CREATE TRIGGER auction_documents_cache_revision
AFTER UPDATE OF active_version ON catdai_auctions.documents
FOR EACH STATEMENT EXECUTE FUNCTION catdai_auctions.advance_cache_revision();

CREATE OR REPLACE FUNCTION public.catdai_auction_cache_revision()
RETURNS text LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT revision::text FROM catdai_auctions.cache_revision WHERE singleton
$$;

REVOKE ALL ON TABLE catdai_auctions.cache_revision FROM PUBLIC;
REVOKE ALL ON FUNCTION catdai_auctions.advance_cache_revision(), public.catdai_auction_cache_revision() FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE catdai_auctions.cache_revision FROM anon;
    REVOKE ALL ON FUNCTION catdai_auctions.advance_cache_revision(), public.catdai_auction_cache_revision() FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE catdai_auctions.cache_revision FROM authenticated;
    REVOKE ALL ON FUNCTION catdai_auctions.advance_cache_revision(), public.catdai_auction_cache_revision() FROM authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT SELECT, UPDATE ON TABLE catdai_auctions.cache_revision TO service_role;
    GRANT EXECUTE ON FUNCTION catdai_auctions.advance_cache_revision(), public.catdai_auction_cache_revision() TO service_role;
  END IF;
END;
$$;
