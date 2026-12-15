-- Source: catdai-api/services/auctions/sql/001_auctions.sql and 002_data_api.sql.

CREATE SCHEMA IF NOT EXISTS catdai_auctions;
REVOKE ALL ON SCHEMA catdai_auctions FROM PUBLIC;

CREATE TABLE IF NOT EXISTS catdai_auctions.editions (
  id text PRIMARY KEY,
  number text NOT NULL,
  publication_date date NOT NULL,
  source_url text NOT NULL,
  availability text NOT NULL CHECK (availability IN ('published', 'unavailable', 'no_part_iv')),
  discovered_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS auctions_edition_date_idx ON catdai_auctions.editions (publication_date DESC, id DESC);

CREATE TABLE IF NOT EXISTS catdai_auctions.documents (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  edition_id text NOT NULL REFERENCES catdai_auctions.editions,
  language text NOT NULL CHECK (language IN ('ro', 'ru')),
  source_url text NOT NULL,
  scope text NOT NULL CHECK (scope IN ('part', 'whole')),
  listed boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processed', 'partial', 'failed', 'unavailable')),
  attempts integer NOT NULL DEFAULT 0,
  last_checked_at timestamptz,
  retry_at timestamptz,
  last_error text,
  page_count integer,
  notice_count integer,
  unresolved_count integer,
  pdf_url text,
  etag text,
  last_modified text,
  pdf_sha256 text,
  content_sha256 text,
  extractor_version text,
  active_version text,
  verified_version text,
  UNIQUE (edition_id, language)
);
CREATE INDEX IF NOT EXISTS auctions_documents_retry_idx ON catdai_auctions.documents (retry_at) WHERE retry_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS catdai_auctions.announcements (
  id text PRIMARY KEY,
  document_id bigint NOT NULL REFERENCES catdai_auctions.documents,
  digest text NOT NULL,
  pdf_page_number integer NOT NULL,
  source_page_number integer,
  UNIQUE (document_id, digest)
);
CREATE INDEX IF NOT EXISTS auctions_announcements_document_idx ON catdai_auctions.announcements (document_id);

CREATE TABLE IF NOT EXISTS catdai_auctions.lots (
  id text PRIMARY KEY,
  announcement_id text NOT NULL REFERENCES catdai_auctions.announcements,
  document_id bigint NOT NULL REFERENCES catdai_auctions.documents,
  version text NOT NULL,
  publication_date date NOT NULL,
  event_key text NOT NULL,
  asset_key text,
  organizer_key text,
  locality_key text,
  district_key text,
  property_type text,
  transaction_type text,
  cadastral_numbers text[] NOT NULL,
  effective_area numeric CHECK (effective_area > 0),
  starting_price numeric CHECK (starting_price >= 0),
  currency text,
  auction_date date,
  status text,
  payload jsonb NOT NULL
);
CREATE INDEX IF NOT EXISTS auctions_lots_document_idx ON catdai_auctions.lots (document_id, version);
CREATE INDEX IF NOT EXISTS auctions_lots_announcement_idx ON catdai_auctions.lots (announcement_id);
CREATE INDEX IF NOT EXISTS auctions_lots_publish_idx ON catdai_auctions.lots (publication_date DESC, id DESC);
CREATE INDEX IF NOT EXISTS auctions_lots_cadastral_idx ON catdai_auctions.lots USING gin (cadastral_numbers);
CREATE INDEX IF NOT EXISTS auctions_lots_event_idx ON catdai_auctions.lots (event_key, publication_date, id);
CREATE INDEX IF NOT EXISTS auctions_lots_history_idx ON catdai_auctions.lots (asset_key, organizer_key, transaction_type, publication_date DESC);
CREATE INDEX IF NOT EXISTS auctions_lots_location_idx ON catdai_auctions.lots (locality_key, district_key);
CREATE INDEX IF NOT EXISTS auctions_lots_district_idx ON catdai_auctions.lots (district_key);
CREATE INDEX IF NOT EXISTS auctions_lots_type_idx ON catdai_auctions.lots (property_type, transaction_type);
CREATE INDEX IF NOT EXISTS auctions_lots_schedule_idx ON catdai_auctions.lots (auction_date);
CREATE INDEX IF NOT EXISTS auctions_lots_price_idx ON catdai_auctions.lots (currency, starting_price);
CREATE INDEX IF NOT EXISTS auctions_lots_area_idx ON catdai_auctions.lots (effective_area);

CREATE TABLE IF NOT EXISTS catdai_auctions.model_cache (
  key text PRIMARY KEY,
  output jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS catdai_auctions.sync_runs (
  id uuid PRIMARY KEY,
  mode text NOT NULL CHECK (mode IN ('incremental', 'historical')),
  trigger text NOT NULL CHECK (trigger IN ('manual', 'daily', 'cli')),
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'completed', 'partial', 'failed')),
  requested_from date,
  requested_to date,
  discovered_through date,
  requested_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  finished_at timestamptz,
  result jsonb,
  error text
);
CREATE UNIQUE INDEX IF NOT EXISTS auctions_one_active_sync_idx ON catdai_auctions.sync_runs ((true))
  WHERE status IN ('queued', 'running');

CREATE OR REPLACE VIEW catdai_auctions.active_lots WITH (security_invoker = true) AS
  SELECT lots.* FROM catdai_auctions.lots JOIN catdai_auctions.documents d
    ON d.id = lots.document_id AND d.active_version = lots.version;

ALTER TABLE catdai_auctions.editions ENABLE ROW LEVEL SECURITY;
ALTER TABLE catdai_auctions.documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE catdai_auctions.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE catdai_auctions.lots ENABLE ROW LEVEL SECURITY;
ALTER TABLE catdai_auctions.model_cache ENABLE ROW LEVEL SECURITY;
ALTER TABLE catdai_auctions.sync_runs ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE VIEW catdai_auctions.canonical_lots WITH (security_invoker = true) AS
  SELECT a.* FROM catdai_auctions.active_lots a
  WHERE NOT EXISTS (
    SELECT 1 FROM catdai_auctions.active_lots b WHERE b.event_key=a.event_key
      AND (b.publication_date,b.id)<(a.publication_date,a.id)
  );

CREATE OR REPLACE VIEW catdai_auctions.amendment_links WITH (security_invoker = true) AS
  SELECT amendment_id, min(original_id) AS original_id
  FROM (
    SELECT a.id AS amendment_id, o.id AS original_id
    FROM catdai_auctions.canonical_lots a
    JOIN catdai_auctions.canonical_lots o ON o.organizer_key=a.organizer_key AND o.status='announced'
      AND o.publication_date<a.publication_date AND (a.transaction_type IS NULL OR a.transaction_type=o.transaction_type)
      AND (
        (a.asset_key IS NOT NULL AND a.asset_key=o.asset_key AND a.auction_date=o.auction_date)
        OR (a.payload->>'referenced_edition_number' = o.payload->>'edition_number'
          AND a.payload->>'referenced_publication_date' = o.publication_date::text
          AND (a.asset_key IS NULL OR a.asset_key=o.asset_key)
          AND (a.auction_date IS NULL OR a.auction_date=o.auction_date))
      )
    WHERE a.status IN ('cancelled','postponed','completed','unsuccessful')
  ) candidates
  GROUP BY amendment_id HAVING count(*) = 1;

CREATE OR REPLACE VIEW catdai_auctions.indexed_lots WITH (security_invoker = true) AS
  SELECT l.*, COALESCE(change.status,l.status) AS effective_status, change.id AS status_update_id,
    link.original_id AS amends_id
  FROM catdai_auctions.canonical_lots l
  LEFT JOIN catdai_auctions.amendment_links link ON link.amendment_id=l.id
  LEFT JOIN LATERAL (
    SELECT a.id,a.status FROM catdai_auctions.amendment_links m
    JOIN catdai_auctions.active_lots a ON a.id=m.amendment_id
    WHERE m.original_id=l.id ORDER BY a.publication_date DESC,a.id DESC LIMIT 1
  ) change ON true;

-- Calls are scoped to these operations and run with the Data API caller's privileges.
ALTER TABLE catdai_auctions.sync_runs
  ADD COLUMN IF NOT EXISTS lease_token uuid,
  ADD COLUMN IF NOT EXISTS lease_until timestamptz;

CREATE OR REPLACE FUNCTION catdai_auctions.matching_lots(p jsonb)
RETURNS SETOF catdai_auctions.indexed_lots
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  SELECT l.*
  FROM catdai_auctions.indexed_lots l
  CROSS JOIN LATERAL (
    SELECT statement_timestamp() AT TIME ZONE 'Europe/Chisinau' AS local_now,
      NULLIF(l.payload->>'application_deadline','')::date AS deadline,
      NULLIF(l.payload->>'application_deadline_time','')::time AS deadline_time
  ) d
  WHERE (p->>'property_type' IS NULL OR l.property_type = p->>'property_type')
    AND (p->>'transaction_type' IS NULL OR l.transaction_type = p->>'transaction_type')
    AND (p->>'locality' IS NULL OR l.locality_key = p->>'locality')
    AND (p->>'district' IS NULL OR l.district_key = p->>'district')
    AND (p->>'cadastral_number' IS NULL OR l.cadastral_numbers @> ARRAY[p->>'cadastral_number'])
    AND (p->>'currency' IS NULL OR l.currency = p->>'currency')
    AND (p->>'min_price' IS NULL OR l.starting_price >= (p->>'min_price')::numeric)
    AND (p->>'max_price' IS NULL OR l.starting_price <= (p->>'max_price')::numeric)
    AND (p->>'min_area' IS NULL OR l.effective_area >= (p->>'min_area')::numeric)
    AND (p->>'max_area' IS NULL OR l.effective_area <= (p->>'max_area')::numeric)
    AND (p->>'auction_from' IS NULL OR l.auction_date >= (p->>'auction_from')::date)
    AND (p->>'auction_to' IS NULL OR l.auction_date <= (p->>'auction_to')::date)
    AND CASE p->>'status'
      WHEN 'unknown' THEN l.effective_status IS NULL
      WHEN 'open' THEN l.effective_status = 'announced'
        AND (l.auction_date > d.local_now::date OR
          (l.auction_date = d.local_now::date AND NULLIF(l.payload->>'auction_time','')::time > d.local_now::time))
        AND (d.deadline IS NULL OR d.deadline > d.local_now::date OR
          (d.deadline = d.local_now::date AND (d.deadline_time IS NULL OR d.deadline_time > d.local_now::time)))
      ELSE p->>'status' IS NULL OR l.effective_status = p->>'status'
    END
$$;

CREATE OR REPLACE FUNCTION catdai_auctions.public_payload(l catdai_auctions.indexed_lots)
RETURNS jsonb
LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path = ''
AS $$
  SELECT l.payload || jsonb_build_object('status',l.effective_status,'published_status',l.status,
    'status_update_id',l.status_update_id,'amends_id',l.amends_id)
$$;

CREATE OR REPLACE FUNCTION public.catdai_auction_query(p_action text, p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  page_no integer := COALESCE((p_payload->>'page')::integer, 1);
  page_size integer := COALESCE((p_payload->>'limit')::integer, 25);
  sort_by text := COALESCE(p_payload->>'sort', 'publication_date');
  ascending_order boolean := COALESCE(p_payload->>'order' = 'asc', false);
BEGIN
  IF page_no NOT BETWEEN 1 AND 100000 OR page_size NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'invalid auction pagination' USING ERRCODE = '22023';
  END IF;

  CASE p_action
  WHEN 'list' THEN
    RETURN (
      WITH candidates AS MATERIALIZED (
        SELECT * FROM catdai_auctions.matching_lots(p_payload)
      ), results AS (
        SELECT catdai_auctions.public_payload(l) AS data, row_number() OVER w AS position
        FROM candidates l
        WINDOW w AS (ORDER BY
          CASE WHEN sort_by = 'price' AND p_payload->>'currency' IS NULL THEN l.currency END ASC NULLS LAST,
          CASE WHEN sort_by = 'price' AND ascending_order THEN l.starting_price END ASC NULLS LAST,
          CASE WHEN sort_by = 'price' AND NOT ascending_order THEN l.starting_price END DESC NULLS LAST,
          CASE WHEN sort_by = 'auction_date' AND ascending_order THEN l.auction_date END ASC NULLS LAST,
          CASE WHEN sort_by = 'auction_date' AND NOT ascending_order THEN l.auction_date END DESC NULLS LAST,
          CASE WHEN sort_by = 'publication_date' AND ascending_order THEN l.publication_date END ASC NULLS LAST,
          CASE WHEN sort_by = 'publication_date' AND NOT ascending_order THEN l.publication_date END DESC NULLS LAST,
          l.id ASC)
        ORDER BY position LIMIT page_size OFFSET (page_no - 1) * page_size
      )
      SELECT jsonb_build_object(
        'total', (SELECT count(*) FROM candidates), 'page', page_no, 'limit', page_size,
        'data', COALESCE((SELECT jsonb_agg(data ORDER BY position) FROM results), '[]'))
    );
  WHEN 'detail' THEN
    RETURN (
      WITH target AS (
        SELECT canonical.id FROM catdai_auctions.active_lots requested
        JOIN catdai_auctions.canonical_lots canonical USING(event_key)
        WHERE requested.id = p_payload->>'id'
      )
      SELECT catdai_auctions.public_payload(l) || jsonb_build_object(
        'publication_sources', (SELECT jsonb_agg(jsonb_build_object(
          'source_url', s.payload->>'source_url', 'edition_id', s.payload->>'edition_id',
          'source_page_number', s.payload->'source_page_number', 'language', s.payload->>'language')
          ORDER BY s.publication_date,s.id) FROM catdai_auctions.active_lots s WHERE s.event_key=l.event_key),
        'status_history', COALESCE((SELECT jsonb_agg(jsonb_build_object('id',a.id,'status',a.status,
          'publication_date',a.publication_date,'source_url',a.payload->>'source_url') ORDER BY a.publication_date,a.id)
          FROM catdai_auctions.amendment_links m JOIN catdai_auctions.active_lots a ON a.id=m.amendment_id
          WHERE m.original_id=l.id),'[]'),
        'announcement_lot_ids', (SELECT jsonb_agg(s.id ORDER BY s.id) FROM catdai_auctions.active_lots s
          WHERE s.announcement_id=l.announcement_id),
        'previous_auction_id', p.id, 'previous_starting_price', p.starting_price, 'previous_currency', p.currency,
        'price_reduced', CASE WHEN p.currency=l.currency AND (p.payload->>'price_terms') IS NOT DISTINCT FROM (l.payload->>'price_terms')
          AND p.starting_price IS NOT NULL AND l.starting_price IS NOT NULL THEN l.starting_price < p.starting_price END,
        'repeat_detected', CASE WHEN p.auction_date < l.auction_date THEN true END
      ) FROM target JOIN catdai_auctions.indexed_lots l USING(id)
      LEFT JOIN LATERAL (
        SELECT s.id,s.starting_price,s.currency,s.auction_date,s.payload
        FROM catdai_auctions.canonical_lots s WHERE s.asset_key=l.asset_key AND s.organizer_key=l.organizer_key
          AND s.transaction_type=l.transaction_type AND s.status='announced' AND l.status='announced'
          AND s.publication_date<l.publication_date AND s.auction_date<=l.auction_date
        ORDER BY s.publication_date DESC,s.auction_date DESC,s.id DESC LIMIT 1
      ) p ON true
    );
  WHEN 'stats' THEN
    RETURN (
      WITH entries AS (SELECT * FROM catdai_auctions.matching_lots(p_payload))
      SELECT jsonb_build_object(
        'total', (SELECT count(*) FROM entries),
        'by_property_type', COALESCE((SELECT jsonb_object_agg(k,n) FROM
          (SELECT COALESCE(property_type,'unknown') k,count(*) n FROM entries GROUP BY 1) x),'{}'),
        'by_transaction_type', COALESCE((SELECT jsonb_object_agg(k,n) FROM
          (SELECT COALESCE(transaction_type,'unknown') k,count(*) n FROM entries GROUP BY 1) x),'{}'),
        'by_status', COALESCE((SELECT jsonb_object_agg(k,n) FROM
          (SELECT COALESCE(effective_status,'unknown') k,count(*) n FROM entries GROUP BY 1) x),'{}'),
        'prices', COALESCE((SELECT jsonb_agg(x ORDER BY currency) FROM
          (SELECT currency,count(*) AS count,min(starting_price) AS min,max(starting_price) AS max FROM entries
            WHERE currency IS NOT NULL AND starting_price IS NOT NULL GROUP BY currency) x),'[]'))
    );
  WHEN 'editions' THEN
    RETURN (
      WITH candidates AS (
        SELECT e.* FROM catdai_auctions.editions e
        WHERE (p_payload->>'from' IS NULL OR e.publication_date >= (p_payload->>'from')::date)
          AND (p_payload->>'to' IS NULL OR e.publication_date <= (p_payload->>'to')::date)
      ), results AS (
        SELECT e.*, (SELECT COALESCE(jsonb_agg(jsonb_build_object(
          'language',d.language,'source_url',d.source_url,'scope',d.scope,'status',d.status,'listed',d.listed,
          'page_count',d.page_count,'notice_count',d.notice_count,'unresolved_count',d.unresolved_count,
          'last_checked_at',d.last_checked_at,'last_error',d.last_error) ORDER BY d.language),'[]')
          FROM catdai_auctions.documents d WHERE d.edition_id=e.id) AS documents
        FROM (SELECT * FROM candidates ORDER BY publication_date DESC,id DESC
          LIMIT page_size OFFSET (page_no - 1) * page_size) e
      )
      SELECT jsonb_build_object('total',(SELECT count(*) FROM candidates),'page',page_no,'limit',page_size,
        'data',COALESCE((SELECT jsonb_agg(results ORDER BY publication_date DESC,id DESC) FROM results),'[]'))
    );
  ELSE
    RAISE EXCEPTION 'invalid auction query' USING ERRCODE = '22023';
  END CASE;
END;
$$;

CREATE OR REPLACE FUNCTION public.catdai_auction_sync(p_action text, p_payload jsonb, p_lease uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  run_data jsonb;
  doc_id bigint;
  revision text;
  complete boolean;
  activate boolean;
  saved_lots integer;
BEGIN
  CASE p_action
  WHEN 'health' THEN
    RETURN 'true'::jsonb;
  WHEN 'enqueue' THEN
    WITH queued AS (
      INSERT INTO catdai_auctions.sync_runs (id,mode,trigger,requested_from,requested_to)
      VALUES ((p_payload->>'id')::uuid,p_payload->>'mode',p_payload->>'trigger',
        (p_payload->>'from')::date,(p_payload->>'to')::date)
      ON CONFLICT DO NOTHING RETURNING id,status
    ) SELECT to_jsonb(queued) INTO run_data FROM queued;
    RETURN run_data;
  WHEN 'run_status' THEN
    RETURN (SELECT to_jsonb(r) - 'lease_token' - 'lease_until' FROM catdai_auctions.sync_runs r
      WHERE r.id=(p_payload->>'id')::uuid);
  WHEN 'newest_discovery' THEN
    RETURN (SELECT to_jsonb(max(discovered_through)) FROM catdai_auctions.sync_runs
      WHERE mode='incremental' AND status IN ('completed','partial'));
  WHEN 'daily_requested' THEN
    RETURN to_jsonb(EXISTS(SELECT 1 FROM catdai_auctions.sync_runs WHERE mode='incremental'
      AND (requested_at AT TIME ZONE 'Europe/Chisinau')::date=(p_payload->>'today')::date));
  WHEN 'claim' THEN
    IF p_lease IS NULL THEN RAISE EXCEPTION 'auction lease required' USING ERRCODE = '22023'; END IF;
    WITH claimed AS (
      UPDATE catdai_auctions.sync_runs SET status='running', started_at=COALESCE(started_at,now()),
        lease_token=p_lease, lease_until=clock_timestamp()+interval '2 minutes'
      WHERE status='queued' OR (status='running' AND (lease_until IS NULL OR lease_until<=clock_timestamp()))
      RETURNING id,mode,requested_from,requested_to
    ) SELECT to_jsonb(claimed) INTO run_data FROM claimed;
    RETURN run_data;
  WHEN 'renew' THEN
    UPDATE catdai_auctions.sync_runs SET lease_until=clock_timestamp()+interval '2 minutes'
      WHERE status='running' AND lease_token=p_lease AND lease_until>clock_timestamp();
    RETURN to_jsonb(FOUND);
  WHEN 'finish' THEN
    IF COALESCE(p_payload->>'status','') NOT IN ('completed','partial','failed') THEN
      RAISE EXCEPTION 'invalid auction job status' USING ERRCODE = '22023';
    END IF;
    UPDATE catdai_auctions.sync_runs SET status=p_payload->>'status', result=p_payload->'result',
      discovered_through=(p_payload->>'discovered_through')::date, error=p_payload->>'error', finished_at=now(),
      lease_token=NULL, lease_until=NULL
    WHERE id=(p_payload->>'id')::uuid AND status='running' AND lease_token=p_lease AND lease_until>clock_timestamp();
    RETURN to_jsonb(FOUND);
  WHEN 'documents' THEN
    RETURN (SELECT COALESCE(jsonb_agg(to_jsonb(d) || jsonb_build_object(
      'publication_date',e.publication_date,'edition_number',e.number) ORDER BY d.language),'[]')
      FROM catdai_auctions.documents d JOIN catdai_auctions.editions e ON e.id=d.edition_id
      WHERE d.edition_id=p_payload->>'id' AND d.listed);
  WHEN 'failed_documents' THEN
    RETURN (SELECT COALESCE(jsonb_agg(found_docs ORDER BY found_docs.retry_at),'[]') FROM (
      SELECT d.*, e.publication_date, e.number AS edition_number
      FROM catdai_auctions.documents d JOIN catdai_auctions.editions e ON e.id=d.edition_id
      WHERE d.retry_at<=now() AND d.listed AND e.availability='published'
      ORDER BY d.retry_at LIMIT (p_payload->>'limit')::int
    ) found_docs);
  WHEN 'model_get' THEN
    RETURN (SELECT output FROM catdai_auctions.model_cache WHERE key=p_payload->>'key');
  ELSE
    NULL;
  END CASE;

  -- Hold the job row while writing to fence a process whose lease was reclaimed.
  PERFORM 1 FROM catdai_auctions.sync_runs WHERE lease_token=p_lease AND status='running'
    AND lease_until>clock_timestamp() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'auction lease lost' USING ERRCODE = '55000'; END IF;

  CASE p_action
  WHEN 'discover_edition' THEN
    INSERT INTO catdai_auctions.editions (id,number,publication_date,source_url,availability)
    VALUES (p_payload->>'id',p_payload->>'number',(p_payload->>'date')::date,p_payload->>'url',p_payload->>'availability')
    ON CONFLICT (id) DO UPDATE SET number=excluded.number, publication_date=excluded.publication_date,
      source_url=excluded.source_url, availability=excluded.availability;

    UPDATE catdai_auctions.documents SET listed=false
    WHERE edition_id=p_payload->>'id' AND language NOT IN (
      SELECT x->>'language' FROM jsonb_array_elements(p_payload->'documents') x
    );
    INSERT INTO catdai_auctions.documents AS d (edition_id,language,source_url,scope)
    SELECT p_payload->>'id',x->>'language',x->>'url',x->>'scope' FROM jsonb_array_elements(p_payload->'documents') x
    ON CONFLICT (edition_id,language) DO UPDATE SET source_url=excluded.source_url, scope=excluded.scope, listed=true,
      status=CASE WHEN NOT d.listed OR (d.source_url,d.scope) IS DISTINCT FROM (excluded.source_url,excluded.scope)
        THEN 'pending' ELSE d.status END;
  WHEN 'mark_checked' THEN
    UPDATE catdai_auctions.documents SET last_checked_at=now(),attempts=0,retry_at=NULL,last_error=NULL,
      status='processed',pdf_sha256=COALESCE(p_payload->>'pdf_hash',pdf_sha256),
      pdf_url=COALESCE(p_payload->>'pdf_url',pdf_url),
      etag=CASE WHEN p_payload->>'pdf_url' IS NULL THEN etag ELSE p_payload->>'etag' END,
      last_modified=CASE WHEN p_payload->>'pdf_url' IS NULL THEN last_modified ELSE p_payload->>'last_modified' END
    WHERE id=(p_payload->>'id')::bigint;
  WHEN 'mark_failure' THEN
    UPDATE catdai_auctions.documents SET status=p_payload->>'status',last_error=p_payload->>'error',
      attempts=attempts+1,last_checked_at=now(),retry_at=now()+(p_payload->>'wait_hours')::float8*interval '1 hour'
    WHERE id=(p_payload->>'id')::bigint;
  WHEN 'model_put' THEN
    INSERT INTO catdai_auctions.model_cache (key,output) VALUES (p_payload->>'key',p_payload->'output')
    ON CONFLICT DO NOTHING;
  WHEN 'save_document' THEN
    doc_id := (p_payload->>'id')::bigint;
    revision := p_payload->>'revision';
    complete := (p_payload->>'unresolved')::integer = 0;
    SELECT complete OR verified_version IS NULL INTO STRICT activate
    FROM catdai_auctions.documents WHERE id=doc_id FOR UPDATE;

    IF activate THEN
      DELETE FROM catdai_auctions.lots WHERE document_id=doc_id AND version=revision;
      INSERT INTO catdai_auctions.announcements (id,document_id,digest,pdf_page_number,source_page_number)
      SELECT a.id,doc_id,a.digest,a.pdf_page_number,a.source_page_number
      FROM jsonb_populate_recordset(NULL::catdai_auctions.announcements, p_payload->'announcements') a
      ON CONFLICT (document_id,digest) DO UPDATE SET
        pdf_page_number=excluded.pdf_page_number,source_page_number=excluded.source_page_number;
      INSERT INTO catdai_auctions.lots (
        id,announcement_id,document_id,version,publication_date,event_key,asset_key,organizer_key,
        locality_key,district_key,property_type,transaction_type,cadastral_numbers,effective_area,
        starting_price,currency,auction_date,status,payload)
      SELECT l.id,a.id,doc_id,revision,l.publication_date,l.event_key,l.asset_key,l.organizer_key,
        l.locality_key,l.district_key,l.property_type,l.transaction_type,l.cadastral_numbers,l.effective_area,
        l.starting_price,l.currency,l.auction_date,l.status,l.payload || jsonb_build_object('announcement_id',a.id)
      FROM jsonb_populate_recordset(NULL::catdai_auctions.lots, p_payload->'lots') l
      JOIN jsonb_populate_recordset(NULL::catdai_auctions.announcements, p_payload->'announcements') incoming
        ON incoming.id=l.announcement_id
      JOIN catdai_auctions.announcements a ON a.document_id=doc_id AND a.digest=incoming.digest;
      GET DIAGNOSTICS saved_lots = ROW_COUNT;
      IF saved_lots <> jsonb_array_length(p_payload->'lots') THEN
        RAISE EXCEPTION 'auction lot has no saved announcement' USING ERRCODE = '23503';
      END IF;
    END IF;

    UPDATE catdai_auctions.documents SET status=CASE WHEN complete THEN 'processed' ELSE 'partial' END,
      last_checked_at=now(),retry_at=CASE WHEN NOT complete THEN now()+interval '1 day' END,
      attempts=CASE WHEN complete THEN 0 ELSE attempts+1 END,last_error=p_payload->>'error',
      page_count=(p_payload->>'page_count')::integer,notice_count=(p_payload->>'notice_count')::integer,
      unresolved_count=(p_payload->>'unresolved')::integer,pdf_url=p_payload->>'pdf_url',etag=p_payload->>'etag',
      last_modified=p_payload->>'last_modified',pdf_sha256=p_payload->>'pdf_hash',
      content_sha256=p_payload->>'content_hash',extractor_version=p_payload->>'extractor_version',
      active_version=CASE WHEN activate THEN revision ELSE active_version END,
      verified_version=CASE WHEN complete THEN revision ELSE verified_version END
    WHERE id=doc_id;
  ELSE
    RAISE EXCEPTION 'invalid auction sync operation' USING ERRCODE = '22023';
  END CASE;
  RETURN 'true'::jsonb;
END;
$$;

REVOKE ALL ON FUNCTION public.catdai_auction_query(text,jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.catdai_auction_sync(text,jsonb,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION catdai_auctions.matching_lots(jsonb), catdai_auctions.public_payload(catdai_auctions.indexed_lots) FROM PUBLIC;

-- Supabase grants default function privileges to these roles. A bare local preview has no API roles.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN
    REVOKE ALL ON FUNCTION public.catdai_auction_query(text,jsonb), public.catdai_auction_sync(text,jsonb,uuid) FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN
    REVOKE ALL ON FUNCTION public.catdai_auction_query(text,jsonb), public.catdai_auction_sync(text,jsonb,uuid) FROM authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN
    GRANT USAGE ON SCHEMA catdai_auctions TO service_role;
    GRANT SELECT, INSERT, UPDATE, DELETE ON catdai_auctions.editions, catdai_auctions.documents,
      catdai_auctions.announcements, catdai_auctions.lots, catdai_auctions.model_cache, catdai_auctions.sync_runs TO service_role;
    GRANT USAGE ON ALL SEQUENCES IN SCHEMA catdai_auctions TO service_role;
    GRANT SELECT ON catdai_auctions.active_lots, catdai_auctions.canonical_lots,
      catdai_auctions.amendment_links, catdai_auctions.indexed_lots TO service_role;
    GRANT EXECUTE ON FUNCTION catdai_auctions.matching_lots(jsonb), catdai_auctions.public_payload(catdai_auctions.indexed_lots) TO service_role;
    GRANT EXECUTE ON FUNCTION public.catdai_auction_query(text,jsonb), public.catdai_auction_sync(text,jsonb,uuid) TO service_role;
  END IF;
END;
$$;
