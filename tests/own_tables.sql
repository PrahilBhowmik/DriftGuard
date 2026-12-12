\set ON_ERROR_STOP on
BEGIN;
CREATE SCHEMA customer_app;
CREATE TABLE customer_app."Ticket Items"(tenant uuid, sku text, quantity numeric, note text, PRIMARY KEY(tenant,sku));
CREATE TABLE customer_app.replica (LIKE customer_app."Ticket Items" INCLUDING ALL);
SET LOCAL search_path=customer_app,public;
INSERT INTO "Ticket Items" VALUES ('00000000-0000-0000-0000-000000000001','tea',3,NULL);
INSERT INTO replica SELECT * FROM "Ticket Items";
SELECT driftguard.register('customer_app."Ticket Items"');
SELECT driftguard.register('customer_app."Ticket Items"');
COMMIT;
CREATE TEMP TABLE target(t regclass);
INSERT INTO target VALUES('customer_app."Ticket Items"');
BEGIN;
UPDATE customer_app."Ticket Items" SET quantity=4;
UPDATE customer_app."Ticket Items" SET note='restocked';
INSERT INTO customer_app."Ticket Items" SELECT tenant,'coffee',2,NULL FROM customer_app.replica;
COMMIT;
DO $$ DECLARE src regclass:=(SELECT t FROM target); BEGIN
 IF (SELECT head<>1 OR checkpoint<>0 FROM driftguard.tables WHERE source=src)
 OR EXISTS(SELECT FROM driftguard.diff(src))
 OR EXISTS(SELECT FROM driftguard.compare_sink(src,'customer_app.replica',0))
 OR (SELECT count(*) FROM driftguard.compare_sink(src,'customer_app.replica',1))<>2
 THEN RAISE EXCEPTION 'baseline, lag or multi-row boundary failed'; END IF;
END $$;
-- Additional negative cases run below after both tables have been exercised.
-- Drop one queued payload while preserving independent reference history.
DELETE FROM driftguard.pending WHERE key->>'sku'='tea' AND source=(SELECT t FROM target);
SELECT driftguard.apply(t) FROM target;
DO $$ DECLARE src regclass:=(SELECT t FROM target); k jsonb; BEGIN
 SELECT key INTO STRICT k FROM driftguard.diff(src);
 IF k->>'sku'<>'tea' OR NOT driftguard.heal(src,k) THEN RAISE EXCEPTION 'lost update or repair failed'; END IF;
 IF driftguard.heal(src,k) OR EXISTS(SELECT FROM driftguard.diff(src)) THEN RAISE EXCEPTION 'repeat repair failed'; END IF;
END $$;
BEGIN;
DELETE FROM customer_app."Ticket Items" WHERE sku='tea';
ROLLBACK;
UPDATE customer_app."Ticket Items" SET sku='espresso' WHERE sku='coffee';
DELETE FROM customer_app."Ticket Items" WHERE sku='tea';
SELECT driftguard.apply(t,1) FROM target;
SELECT driftguard.apply(t) FROM target;
DO $$ DECLARE src regclass:=(SELECT t FROM target); BEGIN
 IF EXISTS(SELECT FROM driftguard.diff(src)) OR
    (SELECT count(*) FROM driftguard.mirror WHERE source=src AND payload IS NULL)<>2 THEN
   RAISE EXCEPTION 'key change or delete failed';
 END IF;
 BEGIN
   TRUNCATE customer_app."Ticket Items";
   RAISE EXCEPTION SQLSTATE 'XX000' USING MESSAGE='truncate unexpectedly allowed';
 EXCEPTION WHEN raise_exception THEN NULL; END;
 BEGIN
   PERFORM driftguard.compare_sink(src,'customer_app.replica',9999);
   RAISE EXCEPTION SQLSTATE 'XX000' USING MESSAGE='future revision accepted';
 EXCEPTION WHEN raise_exception THEN NULL; END;
END $$;
CREATE TABLE customer_app.second(id bigint PRIMARY KEY, valid boolean);
SELECT driftguard.register('customer_app.second');
INSERT INTO customer_app.second VALUES(1,true),(2,false);
SELECT driftguard.apply('customer_app.second');
DO $$ BEGIN
 IF EXISTS(SELECT FROM driftguard.diff('customer_app.second')) OR
    (SELECT count(*) FROM driftguard.mirror WHERE source='customer_app.second'::regclass)<>2
 THEN RAISE EXCEPTION 'second table failed'; END IF;
END $$;
ALTER TABLE customer_app.second DISABLE TRIGGER driftguard_row;
DO $$ BEGIN
 BEGIN
   PERFORM driftguard.diff('customer_app.second');
   RAISE EXCEPTION SQLSTATE 'XX000' USING MESSAGE='disabled capture accepted';
 EXCEPTION WHEN raise_exception THEN NULL; END;
END $$;
ALTER TABLE customer_app.second ENABLE TRIGGER driftguard_row;
ALTER TABLE customer_app.second ADD COLUMN label text;
DO $$ BEGIN
 BEGIN
   PERFORM driftguard.diff('customer_app.second');
   RAISE EXCEPTION SQLSTATE 'XX000' USING MESSAGE='schema drift accepted';
 EXCEPTION WHEN raise_exception THEN NULL; END;
END $$;
SELECT driftguard.unregister('customer_app.second');
SELECT driftguard.unregister('customer_app.second');
DO $$ BEGIN
 IF (SELECT count(*) FROM customer_app.second)<>2 OR
    EXISTS(SELECT FROM driftguard.tables WHERE source='customer_app.second'::regclass) OR
    (SELECT count(*) FROM driftguard.tables)<>1 THEN RAISE EXCEPTION 'unregister failed'; END IF;
END $$;
