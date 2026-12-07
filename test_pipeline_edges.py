"""Additional acceptance checks for a dedicated, running demo stack."""
from demo import sql, expect, wait_for


def caught_up():
    wait_for("SELECT p.rev=c.rev FROM dg.progress p CROSS JOIN ref.clock c", "edge-case delivery")


def drop_next(statement):
    sql("UPDATE dg.progress SET paused=true")
    sql(statement)
    sql("UPDATE dg.progress SET drop_rev=rev+1, paused=false")
    caught_up()


def main():
    caught_up()
    # Probe delivery invariants in rolled-back transactions. Lock progress so
    # the background apply loop cannot observe the synthetic inbox entries.
    for incoming in ("duplicate", "older"):
        stored = "rev+1" if incoming == "duplicate" else "rev+2"
        expect(f"""
            BEGIN;
            SELECT FROM dg.progress FOR UPDATE;
            INSERT INTO sink.orders SELECT 702,NULL,{stored} FROM dg.progress;
            INSERT INTO dg.inbox SELECT rev+1,702,'paid',0 FROM dg.progress;
            SELECT dg.apply_next();
            SELECT status IS NULL FROM sink.orders WHERE id=702;
            ROLLBACK;
        """, "t\nt")
    expect("""
        BEGIN;
        SELECT FROM dg.progress FOR UPDATE;
        INSERT INTO dg.inbox SELECT rev+2,702,'paid',0 FROM dg.progress;
        SELECT dg.apply_next();
        ROLLBACK;
    """, "f")
    before = sql("SELECT rev FROM ref.clock")
    sql("BEGIN; INSERT INTO src.orders VALUES(701,'pending') ON CONFLICT(id) DO UPDATE SET status='pending'; ROLLBACK")
    expect("SELECT rev FROM ref.clock", before)
    try:
        drop_next("INSERT INTO src.orders VALUES(701,'pending') ON CONFLICT(id) DO UPDATE SET status='pending'")
        expect("SELECT count(*) FROM dg.aligned_diff WHERE id=701 AND actual IS NULL", "1")
        expect("SELECT dg.heal_order(701)", "t")
        expect("SELECT dg.heal_order(701)", "f")
        drop_next("DELETE FROM src.orders WHERE id=701")
        expect("SELECT count(*) FROM dg.aligned_diff WHERE id=701 AND expected IS NULL", "1")
        expect("SELECT dg.heal_order(701)", "t")
        expect("SELECT status IS NULL FROM sink.orders WHERE id=701", "t")
        sql("INSERT INTO src.orders VALUES(701,'pending')")
        caught_up()
        drop_next("UPDATE src.orders SET status='paid' WHERE id=701")
        sql("UPDATE src.orders SET status='shipped' WHERE id=701")
        caught_up()
        expect("SELECT dg.heal_order(701)", "f")
        expect("SELECT status FROM sink.orders WHERE id=701", "shipped")
        expect("SELECT count(*) FROM dg.aligned_diff WHERE id=701", "0")
        sql("DELETE FROM src.orders WHERE id=701")
        caught_up()
        print("Verified duplicate and stale delivery, checkpoint gap, rollback, dropped insert, missed delete, repeat heal, reinsertion and superseded repair.")
    finally:
        sql("UPDATE dg.progress SET paused=false,drop_rev=NULL")


if __name__ == "__main__":
    main()
