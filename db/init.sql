CREATE SCHEMA src;
CREATE SCHEMA ref;
CREATE SCHEMA dg;
CREATE SCHEMA sink;
CREATE TABLE src.orders (id bigint PRIMARY KEY, status text NOT NULL);
CREATE TABLE ref.clock (singleton boolean PRIMARY KEY CHECK(singleton), rev bigint NOT NULL);
INSERT INTO ref.clock VALUES (true,0);
CREATE TABLE src.marker (rev bigint PRIMARY KEY, order_id bigint NOT NULL);
CREATE TABLE ref.history (rev bigint PRIMARY KEY, id bigint NOT NULL, status text);
CREATE INDEX history_key_rev ON ref.history(id,rev DESC);
-- Each mutation receives its own marker. The worker publishes one marker at
-- a time. The initial demo accepts exactly one order mutation per transaction.
CREATE FUNCTION ref.record_order() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r bigint; k bigint;
BEGIN
  IF TG_OP='UPDATE' AND NEW.id<>OLD.id THEN RAISE EXCEPTION 'Order keys are immutable'; END IF;
  IF current_setting('dg.wrote_order',true)='yes' THEN
    RAISE EXCEPTION 'First slice supports one order mutation per transaction';
  END IF;
  PERFORM set_config('dg.wrote_order','yes',true);
  UPDATE ref.clock SET rev=rev+1 RETURNING rev INTO r;
  k := CASE WHEN TG_OP='DELETE' THEN OLD.id ELSE NEW.id END;
  INSERT INTO ref.history VALUES(r,k,CASE WHEN TG_OP='DELETE' THEN NULL ELSE NEW.status END);
  INSERT INTO src.marker VALUES(r,k);
  RETURN NULL;
END $$;
CREATE TRIGGER record_order AFTER INSERT OR UPDATE OR DELETE ON src.orders
FOR EACH ROW EXECUTE FUNCTION ref.record_order();
CREATE PUBLICATION driftguard_pub FOR TABLE src.orders,src.marker;

CREATE TABLE dg.inbox (rev bigint PRIMARY KEY, id bigint NOT NULL, status text, marker_lsn bigint NOT NULL);
CREATE TABLE dg.stage (tx bigint PRIMARY KEY, id bigint NOT NULL, status text);
CREATE TABLE dg.progress (singleton boolean PRIMARY KEY CHECK(singleton), rev bigint NOT NULL, paused boolean NOT NULL, drop_rev bigint);
INSERT INTO dg.progress VALUES(true,0,false,NULL);
CREATE TABLE sink.orders (id bigint PRIMARY KEY, status text, rev bigint NOT NULL);
CREATE FUNCTION dg.apply_next() RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE p dg.progress; e dg.inbox;
BEGIN
  SELECT * INTO STRICT p FROM dg.progress FOR UPDATE;
  IF p.paused THEN RETURN false; END IF;
  SELECT * INTO e FROM dg.inbox WHERE rev=p.rev+1;
  IF NOT FOUND THEN RETURN false; END IF;
  IF e.rev IS DISTINCT FROM p.drop_rev THEN
    INSERT INTO sink.orders VALUES(e.id,e.status,e.rev)
    ON CONFLICT(id) DO UPDATE SET status=excluded.status,rev=excluded.rev
    WHERE excluded.rev>sink.orders.rev;
  END IF;
  UPDATE dg.progress SET rev=e.rev,drop_rev=CASE WHEN drop_rev=e.rev THEN NULL ELSE drop_rev END;
  RETURN true;
END $$;
CREATE VIEW dg.aligned_diff AS
WITH last_value AS (
  SELECT DISTINCT ON (h.id) h.id,h.status FROM ref.history h
  WHERE h.rev <= (SELECT rev FROM dg.progress) ORDER BY h.id,h.rev DESC
), expected AS (SELECT * FROM last_value WHERE status IS NOT NULL),
actual AS (SELECT id,status FROM sink.orders WHERE status IS NOT NULL)
SELECT id,expected.status AS expected,actual.status AS actual FROM expected
FULL JOIN actual USING(id) WHERE expected.status IS DISTINCT FROM actual.status;
CREATE VIEW dg.naive_diff AS
SELECT id,s.status AS expected,a.status AS actual FROM src.orders s
FULL JOIN (SELECT * FROM sink.orders WHERE status IS NOT NULL) a USING(id)
WHERE s.status IS DISTINCT FROM a.status;

CREATE FUNCTION dg.heal_order(k bigint) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE checkpoint bigint; expected ref.history;
BEGIN
  SELECT rev INTO checkpoint FROM dg.progress FOR UPDATE;
  IF NOT EXISTS (SELECT FROM dg.aligned_diff WHERE id=k) THEN RETURN false; END IF;
  SELECT * INTO expected FROM ref.history WHERE id=k AND rev<=checkpoint ORDER BY rev DESC LIMIT 1;
  INSERT INTO sink.orders VALUES(k,expected.status,coalesce(expected.rev,checkpoint))
  ON CONFLICT(id) DO UPDATE SET status=excluded.status,rev=excluded.rev;
  RETURN true;
END $$;
