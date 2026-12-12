-- DriftGuard table adapter 1. Run using psql as a trusted, non-superuser table owner.
\set ON_ERROR_STOP on
BEGIN;
SELECT pg_advisory_xact_lock(146475936, 1);
SELECT to_regnamespace('driftguard') IS NOT NULL AS already_installed \gset
\if :already_installed
DO $$ BEGIN
  IF (SELECT version FROM driftguard.installation) IS DISTINCT FROM 1 THEN
    RAISE EXCEPTION 'Unsupported DriftGuard installation version';
  END IF;
END $$;
\else
CREATE SCHEMA driftguard;
REVOKE ALL ON SCHEMA driftguard FROM PUBLIC;
CREATE TABLE driftguard.installation(version integer PRIMARY KEY);
INSERT INTO driftguard.installation VALUES(1);

CREATE TABLE driftguard.tables (
  source regclass PRIMARY KEY, keys text[] NOT NULL, signature jsonb NOT NULL,
  head bigint NOT NULL DEFAULT 0, checkpoint bigint NOT NULL DEFAULT 0, writer_xid xid8
);
CREATE TABLE driftguard.history (
  source regclass NOT NULL REFERENCES driftguard.tables, key jsonb NOT NULL,
  rev bigint NOT NULL, payload jsonb, PRIMARY KEY(source,key,rev)
);
CREATE TABLE driftguard.pending (LIKE driftguard.history INCLUDING ALL);
CREATE INDEX pending_revision ON driftguard.pending(source,rev);
CREATE TABLE driftguard.mirror (
  source regclass NOT NULL REFERENCES driftguard.tables, key jsonb NOT NULL,
  rev bigint NOT NULL, payload jsonb, PRIMARY KEY(source,key)
);

CREATE FUNCTION driftguard.signature(t regclass) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
  SELECT jsonb_object_agg(attname,jsonb_build_array(atttypid::int,atttypmod,attcollation::int))
  FROM pg_attribute WHERE attrelid=t AND attnum>0 AND NOT attisdropped
$$;
CREATE FUNCTION driftguard.key_columns(t regclass) RETURNS text[]
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
  SELECT array_agg(a.attname::text ORDER BY k.pos)
  FROM pg_index i CROSS JOIN LATERAL unnest(i.indkey) WITH ORDINALITY k(num,pos)
  JOIN pg_attribute a ON a.attrelid=t AND a.attnum=k.num
  WHERE i.indrelid=t AND i.indisprimary AND k.pos<=i.indnkeyatts
$$;
CREATE FUNCTION driftguard.row_key(doc jsonb, cols text[]) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
  SELECT jsonb_object_agg(k,doc->k) FROM unnest(cols) k
$$;

CREATE FUNCTION driftguard.capture_row() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog
SET TimeZone='UTC' SET DateStyle='ISO, YMD' SET bytea_output='hex' AS $$
DECLARE cfg driftguard.tables; doc jsonb; oldkey jsonb; newkey jsonb;
BEGIN
  IF TG_OP='TRUNCATE' THEN RAISE EXCEPTION 'Use DELETE on registered tables so each key is captured'; END IF;
  UPDATE driftguard.tables SET
    head=head+CASE WHEN writer_xid IS DISTINCT FROM pg_current_xact_id() THEN 1 ELSE 0 END,
    writer_xid=pg_current_xact_id()
    WHERE source=TG_RELID RETURNING * INTO STRICT cfg;
  IF cfg.signature <> driftguard.signature(TG_RELID) THEN RAISE EXCEPTION 'Registered table schema changed'; END IF;
  IF TG_OP IN ('UPDATE','DELETE') THEN oldkey:=driftguard.row_key(to_jsonb(OLD),cfg.keys); END IF;
  IF TG_OP IN ('UPDATE','INSERT') THEN
    doc:=to_jsonb(NEW); newkey:=driftguard.row_key(doc,cfg.keys);
  END IF;
  IF oldkey IS NOT NULL AND oldkey IS DISTINCT FROM newkey THEN
    INSERT INTO driftguard.history VALUES(TG_RELID,oldkey,cfg.head,NULL)
      ON CONFLICT(source,key,rev) DO UPDATE SET payload=NULL;
    INSERT INTO driftguard.pending VALUES(TG_RELID,oldkey,cfg.head,NULL)
      ON CONFLICT(source,key,rev) DO UPDATE SET payload=NULL;
  END IF;
  IF newkey IS NOT NULL THEN
    INSERT INTO driftguard.history VALUES(TG_RELID,newkey,cfg.head,doc)
      ON CONFLICT(source,key,rev) DO UPDATE SET payload=excluded.payload;
    INSERT INTO driftguard.pending VALUES(TG_RELID,newkey,cfg.head,doc)
      ON CONFLICT(source,key,rev) DO UPDATE SET payload=excluded.payload;
  END IF;
  RETURN NULL;
END $$;

CREATE FUNCTION driftguard.register(t regclass) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog SET TimeZone='UTC' SET DateStyle='ISO, YMD' SET bytea_output='hex' AS $$
DECLARE cols text[]; sig jsonb; existing driftguard.tables;
BEGIN
  IF NOT EXISTS (SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE c.oid=t AND c.relkind='r' AND c.relpersistence='p' AND NOT c.relrowsecurity
      AND n.nspname NOT IN ('driftguard','information_schema') AND n.nspname !~ '^pg_')
    OR EXISTS (SELECT FROM pg_inherits WHERE inhrelid=t OR inhparent=t)
    THEN RAISE EXCEPTION 'Choose an ordinary permanent user table without inheritance, partitions or RLS'; END IF;
  EXECUTE format('LOCK TABLE %s IN SHARE ROW EXCLUSIVE MODE',t);
  cols:=driftguard.key_columns(t); sig:=driftguard.signature(t);
  IF cols IS NULL THEN RAISE EXCEPTION 'A primary key is required'; END IF;
  IF EXISTS (SELECT FROM pg_attribute a JOIN pg_type typ ON typ.oid=a.atttypid
      WHERE a.attrelid=t AND a.attnum>0 AND NOT a.attisdropped AND
      (typ.typnamespace <> 'pg_catalog'::regnamespace OR typ.typname NOT IN
       ('int2','int4','int8','numeric','bool','text','varchar','uuid','date','timestamp','timestamptz','jsonb','bytea')
       OR (a.attname=ANY(cols) AND (typ.typname NOT IN ('int2','int4','int8','text','varchar','uuid')
         OR EXISTS (SELECT FROM pg_collation WHERE oid=a.attcollation AND NOT collisdeterministic)))))
    THEN RAISE EXCEPTION 'Unsupported column or primary key type. See the table guide'; END IF;
  SELECT * INTO existing FROM driftguard.tables WHERE source=t;
  IF FOUND THEN
    IF existing.signature<>sig OR existing.keys<>cols THEN RAISE EXCEPTION 'Registered schema changed'; END IF;
    RETURN;
  END IF;
  INSERT INTO driftguard.tables(source,keys,signature) VALUES(t,cols,sig);
  EXECUTE format('INSERT INTO driftguard.history SELECT $1, driftguard.row_key(to_jsonb(s),$2),0,to_jsonb(s) FROM %s s',t)
    USING t,cols;
  INSERT INTO driftguard.mirror SELECT source,key,rev,payload FROM driftguard.history WHERE source=t;
  EXECUTE format('CREATE TRIGGER driftguard_row AFTER INSERT OR UPDATE OR DELETE ON %s FOR EACH ROW EXECUTE FUNCTION driftguard.capture_row()',t);
  EXECUTE format('CREATE TRIGGER driftguard_truncate BEFORE TRUNCATE ON %s FOR EACH STATEMENT EXECUTE FUNCTION driftguard.capture_row()',t);
END $$;

CREATE FUNCTION driftguard.apply(t regclass, revisions integer DEFAULT 100) RETURNS bigint
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE cfg driftguard.tables; upto bigint;
BEGIN
  IF revisions IS NULL OR revisions<1 THEN RAISE EXCEPTION 'revisions must be positive'; END IF;
  SELECT * INTO STRICT cfg FROM driftguard.tables WHERE source=t FOR UPDATE;
  upto:=least(cfg.head,cfg.checkpoint+revisions);
  INSERT INTO driftguard.mirror AS m
    SELECT DISTINCT ON (key) source,key,rev,payload FROM driftguard.pending
    WHERE source=t AND rev>cfg.checkpoint AND rev<=upto ORDER BY key,rev DESC
    ON CONFLICT(source,key) DO UPDATE SET rev=excluded.rev,payload=excluded.payload WHERE m.rev<excluded.rev;
  DELETE FROM driftguard.pending WHERE source=t AND rev<=upto;
  UPDATE driftguard.tables SET checkpoint=upto WHERE source=t;
  RETURN upto;
END $$;

CREATE FUNCTION driftguard.expected(t regclass, boundary bigint)
RETURNS TABLE(key jsonb,payload jsonb) LANGUAGE sql STABLE AS $$
  SELECT s.key,s.payload FROM (
    SELECT DISTINCT ON (h.key) h.key,h.payload FROM driftguard.history h
    WHERE h.source=t AND h.rev<=boundary ORDER BY h.key,h.rev DESC
  ) s WHERE s.payload IS NOT NULL
$$;
CREATE FUNCTION driftguard.check_source(cfg driftguard.tables) RETURNS void
LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $$
BEGIN
  IF cfg.signature IS DISTINCT FROM driftguard.signature(cfg.source)
    OR cfg.keys IS DISTINCT FROM driftguard.key_columns(cfg.source)
    OR NOT EXISTS (SELECT FROM pg_class WHERE oid=cfg.source AND NOT relrowsecurity)
    THEN RAISE EXCEPTION 'Registered table schema changed'; END IF;
  IF (SELECT count(*) FROM pg_trigger WHERE tgrelid=cfg.source
      AND tgname IN ('driftguard_row','driftguard_truncate') AND tgenabled IN ('O','A')
      AND tgfoid='driftguard.capture_row()'::regprocedure)<>2
    THEN RAISE EXCEPTION 'Capture is disabled or missing. Investigate coverage before rebaselining'; END IF;
END $$;
CREATE FUNCTION driftguard.diff(t regclass)
RETURNS TABLE(key jsonb,expected jsonb,actual jsonb) LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $$
DECLARE cfg driftguard.tables;
BEGIN
  SELECT * INTO STRICT cfg FROM driftguard.tables WHERE source=t;
  PERFORM driftguard.check_source(cfg);
  RETURN QUERY SELECT coalesce(e.key,m.key),e.payload,m.payload
    FROM driftguard.expected(t,cfg.checkpoint) e FULL JOIN
      (SELECT s.key,s.payload FROM driftguard.mirror s WHERE s.source=t AND s.payload IS NOT NULL) m USING(key)
    WHERE e.payload IS DISTINCT FROM m.payload;
END $$;

CREATE FUNCTION driftguard.compare_sink(t regclass, target regclass, boundary bigint)
RETURNS TABLE(key jsonb,expected jsonb,actual jsonb) LANGUAGE plpgsql STABLE SET search_path=pg_catalog
SET TimeZone='UTC' SET DateStyle='ISO, YMD' SET bytea_output='hex' AS $$
DECLARE cfg driftguard.tables;
BEGIN
  SELECT * INTO STRICT cfg FROM driftguard.tables WHERE source=t;
  PERFORM driftguard.check_source(cfg);
  IF boundary IS NULL OR boundary<0 OR boundary>cfg.head THEN RAISE EXCEPTION 'Invalid source revision'; END IF;
  IF cfg.signature IS DISTINCT FROM driftguard.signature(target) OR cfg.signature IS DISTINCT FROM driftguard.signature(t)
    OR cfg.keys IS DISTINCT FROM driftguard.key_columns(target) OR cfg.keys IS DISTINCT FROM driftguard.key_columns(t)
    THEN RAISE EXCEPTION 'Source and target schemas and primary keys must match registration'; END IF;
  IF EXISTS (SELECT FROM pg_class WHERE oid=target AND (relkind<>'r' OR relrowsecurity))
    OR EXISTS (SELECT FROM pg_inherits WHERE inhparent=target OR inhrelid=target)
    THEN RAISE EXCEPTION 'Choose an ordinary sink table without inheritance, partitions or RLS'; END IF;
  RETURN QUERY EXECUTE format('SELECT coalesce(e.key,a.key),e.payload,a.payload
    FROM driftguard.expected($1,$2) e FULL JOIN
    (SELECT driftguard.row_key(to_jsonb(s),$3) AS key,to_jsonb(s) AS payload FROM %s s) a USING(key)
    WHERE e.payload IS DISTINCT FROM a.payload',target) USING t,boundary,cfg.keys;
END $$;

CREATE FUNCTION driftguard.heal(t regclass,k jsonb) RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE boundary bigint; wanted jsonb;
BEGIN
  SELECT checkpoint INTO STRICT boundary FROM driftguard.tables WHERE source=t FOR UPDATE;
  SELECT d.expected INTO wanted FROM driftguard.diff(t) d WHERE d.key=k;
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO driftguard.mirror VALUES(t,k,boundary,wanted) ON CONFLICT(source,key)
    DO UPDATE SET rev=excluded.rev,payload=excluded.payload;
  RETURN true;
END $$;
CREATE FUNCTION driftguard.unregister(t regclass) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  EXECUTE format('LOCK TABLE %s IN SHARE ROW EXCLUSIVE MODE',t);
  PERFORM 1 FROM driftguard.tables WHERE source=t FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  EXECUTE format('DROP TRIGGER IF EXISTS driftguard_row ON %s',t);
  EXECUTE format('DROP TRIGGER IF EXISTS driftguard_truncate ON %s',t);
  DELETE FROM driftguard.pending WHERE source=t;
  DELETE FROM driftguard.mirror WHERE source=t;
  DELETE FROM driftguard.history WHERE source=t;
  DELETE FROM driftguard.tables WHERE source=t;
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA driftguard FROM PUBLIC;
\endif
COMMIT;
