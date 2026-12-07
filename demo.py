"""Run the lag, loss and repair acceptance scenario against the local Compose stack."""
import argparse
import json
import subprocess
import time
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def sql(statement):
    result = subprocess.run(
        ["docker", "compose", "exec", "-T", "db", "psql", "-XAtq",
         "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "driftguard"],
        cwd=ROOT, input=statement, capture_output=True, text=True, check=False,
    )
    if result.returncode:
        raise RuntimeError(result.stderr.strip())
    return result.stdout.strip()


def wait_for(query, description):
    deadline = time.monotonic() + 60
    while time.monotonic() < deadline:
        if sql(query) == "t":
            return
        time.sleep(0.3)
    raise TimeoutError(f"Timed out waiting for {description}. Check docker compose logs capture.")


def expect(query, wanted):
    actual = sql(query)
    if actual != wanted:
        raise RuntimeError(f"{query}: expected {wanted!r}, got {actual!r}")


def main(record=None, delay=0):
    frames = []
    started = datetime.now(timezone.utc).isoformat()

    def snapshot(phase):
        if record is None:
            return
        state = json.loads(sql("""
            SELECT json_build_object('head', c.rev, 'checkpoint', p.rev,
              'source', (SELECT json_agg(s ORDER BY id) FROM
                (SELECT id,status FROM src.orders WHERE id IN (41,42,43)) s),
              'sink', (SELECT json_agg(s ORDER BY id) FROM
                (SELECT id,status FROM sink.orders WHERE id IN (41,42,43) AND status IS NOT NULL) s),
              'naive', (SELECT count(*) FROM dg.naive_diff WHERE id IN (41,42,43)),
              'aligned', (SELECT count(*) FROM dg.aligned_diff WHERE id IN (41,42,43)))
            FROM dg.progress p CROSS JOIN ref.clock c
        """))
        frames.append(dict(phase=phase, **state))
        temporary = record.with_suffix(".tmp")
        temporary.write_text(json.dumps(dict(started=started, frames=frames), indent=2) + "\n",
                             encoding="utf-8")
        temporary.replace(record)
        time.sleep(delay)

    wait_for("SELECT EXISTS (SELECT FROM pg_replication_slots WHERE slot_name='driftguard' AND active)", "capture")
    # Run on a dedicated demo stack with no other workload writer.
    caught_up = "SELECT p.rev=c.rev FROM dg.progress p CROSS JOIN ref.clock c"
    wait_for(caught_up, "initial catch-up")
    if record is not None:
        for key, status in [(41, "shipped"), (43, "pending")]:
            sql(f"INSERT INTO src.orders VALUES({key},'{status}') ON CONFLICT(id) DO UPDATE SET status=excluded.status")
    sql("INSERT INTO src.orders VALUES(42,'pending') ON CONFLICT(id) DO UPDATE SET status='pending'")
    wait_for(caught_up, "pending order")
    try:
        snapshot("ready")
        sql("UPDATE dg.progress SET paused=true")
        sql("UPDATE src.orders SET status='paid' WHERE id=42")
        expect("SELECT expected || '/' || actual FROM dg.naive_diff WHERE id=42", "paid/pending")
        expect("SELECT count(*) FROM dg.aligned_diff WHERE id=42", "0")
        snapshot("lag")
        print("Lag: naive comparison flags order 42; aligned comparison is clean.", flush=True)

        sql("UPDATE dg.progress SET drop_rev=rev+1,paused=false")
        sql("INSERT INTO src.orders VALUES(43,'paid') ON CONFLICT(id) DO UPDATE SET status='paid'")
        wait_for(caught_up, "checkpoint to pass the dropped update")
        expect("SELECT expected || '/' || actual FROM dg.aligned_diff WHERE id=42", "paid/pending")
        expect("SELECT count(*) FROM dg.aligned_diff WHERE id=43", "0")
        snapshot("drift")
        print("Loss: order 42 is stale after the checkpoint advances; order 43 matches.", flush=True)

        expect("SELECT dg.heal_order(42)", "t")
        snapshot("repair")
        expect("SELECT count(*) FROM dg.aligned_diff WHERE id=42", "0")
        expect("SELECT dg.heal_order(42)", "f")
        snapshot("verified")
        print("Heal: order 42 matches at the checkpoint; repeating repair changes nothing.", flush=True)
        sql("DELETE FROM src.orders WHERE id=42")
        wait_for(caught_up, "delete")
        expect("SELECT status IS NULL FROM sink.orders WHERE id=42", "t")
        snapshot("deleted")
        expect("SELECT count(*) FROM dg.aligned_diff WHERE id=42", "0")
        print("Delete: versioned tombstone verified.", flush=True)
    finally:
        sql("UPDATE dg.progress SET paused=false,drop_rev=NULL")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--record", type=Path, help="Write atomic trace snapshots to this JSON file")
    parser.add_argument("--delay", type=float, default=0, help="Seconds to hold each recorded frame")
    args = parser.parse_args()
    if args.delay < 0:
        parser.error("Delay must be nonnegative")
    main(args.record, args.delay)
