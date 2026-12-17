# DriftGuard

[Watch the 56-second sandbox tutorial](https://prahilbhowmik.github.io/DriftGuard/#sandbox-video) to see a delayed inventory change, a dropped delivery and a one-row repair.

[Launch the live PostgreSQL sandbox](https://prahilbhowmik.github.io/DriftGuard/sandbox.html). Save a row, drop the next delivery and heal the affected SKU. Each tab runs the SQL adapter in an isolated, in-memory PGlite database. Reloading clears the session. The Debezium walkthrough is separate.

To serve the sandbox locally, run `npm ci` and `npm run build` in `web` before serving `web/public`. The build copies the pinned browser engine and extracts the fresh-install SQL from the released adapter source. `npm test` runs this build before Playwright.

[Watch the installation on an existing PostgreSQL inventory table](https://prahilbhowmik.github.io/DriftGuard/#installation-video). The recording follows the public SQL installer through registration, apply, mismatch detection and verified repair.

[Watch the narrated product demonstration](https://prahilbhowmik.github.io/DriftGuard/#video) or [try the interactive walkthrough](https://prahilbhowmik.github.io/DriftGuard/#demo).

DriftGuard verifies PostgreSQL rows at a sink checkpoint. For your own PostgreSQL 16 tables, [download the SQL installer](https://github.com/PrahilBhowmik/DriftGuard/releases/download/v0.3.0/driftguard.sql) and follow the [installation and user guide](https://prahilbhowmik.github.io/DriftGuard/guide.html). The adapter discovers primary keys, snapshots existing rows, captures transactional changes, and compares or repairs a managed JSONB mirror. It can also compare a same-database sink that supplies its applied source revision.

The implementation proceeds in three steps: atomically register and snapshot each source, capture independent reference history and queued changes, then advance the managed sink in whole revisions and verify at its checkpoint. Registration and repair are explicit operator actions. A per-table revision can include multiple rows in one transaction.

The separate orders walkthrough uses Postgres logical replication and embedded Debezium. The one-order-per-transaction constraint below applies to that demo.

## Run the acceptance demo

[Open the interactive pipeline walkthrough](https://prahilbhowmik.github.io/DriftGuard/). The public viewer replays six snapshots captured from a real test run. Use Play or Step to compare the order tables, then choose Heal when drift is detected. Run locally in the navigation includes download and live-viewer instructions.

To follow a running local pipeline, serve only the viewer directory with `python -m http.server 8000 --bind 127.0.0.1 --directory web/public`, open `http://127.0.0.1:8000/?live=1`, and run `python demo.py --record web/public/live.json --delay 4` in a second terminal after starting Compose. Trace capture seeds synthetic orders 41, 42 and 43 and snapshots both tables in a single SQL statement per phase.

For the contest walkthrough, see the [illustrated pipeline report](output/pdf/driftguard-illustrated-report.pdf) and [Codex evidence pack](docs/codex-evidence.md).

Start Docker with Linux containers, then run these commands from this directory. Python 3 runs the demo using its standard library. Docker builds the Java 21 worker and installs its Maven dependencies.

```sh
python setup_demo.py
docker compose up --build -d
python demo.py
```

For a release ZIP, extract it first and open a terminal in the directory containing `compose.yaml`. The first build needs internet access for the container images and Maven dependencies. Setup creates an ignored local password file and preserves it on reruns. Keep it with its database volume. Existing installations from the original preview should supply their existing database password through `DRIFTGUARD_DB_PASSWORD` before using the updated Compose file.

Run the configuration tests with `python -m unittest discover -s tests -v`. The integration test is `python demo.py`; a successful run prints results for lag, loss, heal and delete and exits with status zero.

The script waits for logical capture, sets order 42 to pending, pauses sink delivery, and changes the source to paid. It checks for a naive false alarm, drops the pending delivery, verifies drift after another order passes, repairs the affected key twice to test idempotence, then verifies a delete. Run it against the dedicated demo stack with no concurrent workload generator. It writes orders 42 and 43. Reruns reuse the volumes and revision sequence.

```sh
docker compose exec db psql -U postgres -d driftguard
```

Inspect `dg.naive_diff`, `dg.aligned_diff`, `dg.progress` and `dg.inbox`. For a comparison and checkpoint spanning multiple queries, use one read-only repeatable-read transaction. `docker compose stop` stops the services and preserves the database and offsets.

## First-slice boundaries

The source starts empty, capture must be streaming before the first write, and each source transaction changes one order. A trigger enforces that limit and records a revision, history and marker atomically. Source marker revisions serialize changes. Debezium captures actual order records from the WAL, stages them durably by transaction ID, and joins them with their markers. The stored marker LSN is for inspection. The sink advances only one consecutive revision per transaction. The demo pauses delivery while capture continues.

The exact comparator is implemented as read-only views. The repair function serializes with the sink writer and rechecks the key at the locked checkpoint. This local-only stack exposes no database port on the host and uses demo credentials. Multi-row source transactions, separate database roles, the dashboard, checksum ranges and the remaining chaos controls are future milestones.
