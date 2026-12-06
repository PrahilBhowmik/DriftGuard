"""Run the lag, loss and repair acceptance scenario against the local Compose stack."""
import subprocess
import time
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


def main():
    wait_for("SELECT EXISTS (SELECT FROM pg_replication_slots WHERE slot_name='driftguard' AND active)", "capture")
    # Run on a dedicated demo stack with no other workload writer.
    caught_up = "SELECT p.rev=c.rev FROM dg.progress p CROSS JOIN ref.clock c"
    wait_for(caught_up, "initial catch-up")
    sql("INSERT INTO src.orders VALUES(42,'pending') ON CONFLICT(id) DO UPDATE SET status='pending'")
    wait_for(caught_up, "pending order")
    try:
        sql("UPDATE dg.progress SET paused=true")
        sql("UPDATE src.orders SET status='paid' WHERE id=42")
        expect("SELECT expected || '/' || actual FROM dg.naive_diff WHERE id=42", "paid/pending")
        expect("SELECT count(*) FROM dg.aligned_diff WHERE id=42", "0")
        print("Lag: naive comparison flags order 42; aligned comparison is clean.", flush=True)

        sql("UPDATE dg.progress SET drop_rev=rev+1,paused=false")
        sql("INSERT INTO src.orders VALUES(43,'paid') ON CONFLICT(id) DO UPDATE SET status='paid'")
        wait_for(caught_up, "checkpoint to pass the dropped update")
        expect("SELECT expected || '/' || actual FROM dg.aligned_diff WHERE id=42", "paid/pending")
        expect("SELECT count(*) FROM dg.aligned_diff WHERE id=43", "0")
        print("Loss: order 42 is stale after the checkpoint advances; order 43 matches.", flush=True)

        expect("SELECT dg.heal_order(42)", "t")
        expect("SELECT count(*) FROM dg.aligned_diff WHERE id=42", "0")
        expect("SELECT dg.heal_order(42)", "f")
        print("Heal: order 42 matches at the checkpoint; repeating repair changes nothing.", flush=True)
        sql("DELETE FROM src.orders WHERE id=42")
        wait_for(caught_up, "delete")
        expect("SELECT status IS NULL FROM sink.orders WHERE id=42", "t")
        expect("SELECT count(*) FROM dg.aligned_diff WHERE id=42", "0")
        print("Delete: versioned tombstone verified.", flush=True)
    finally:
        sql("UPDATE dg.progress SET paused=false,drop_rev=NULL")


if __name__ == "__main__":
    main()
