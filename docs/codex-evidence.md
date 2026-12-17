# DriftGuard · Codex evidence pack

**Build with Codex · PrahilBhowmik · December 6–17, 2026**

A customer pays, but the dashboard still shows “pending.” A comparison against the latest source flags the row immediately. DriftGuard asks which version the sink has processed and checks the row against independent source history at that revision. That distinction determines whether an operator should wait or repair.

[Live product](https://prahilbhowmik.github.io/DriftGuard/) · [Source and history](https://github.com/PrahilBhowmik/DriftGuard) · [Agent instructions](../AGENTS.md) · [Passing acceptance run](https://github.com/PrahilBhowmik/DriftGuard/actions/runs/50098975507)

## Judge walkthrough

Open the [live sandbox](https://prahilbhowmik.github.io/DriftGuard/sandbox.html) in a fresh tab. Leave the suggested SKU and quantity in place. Each click runs the PostgreSQL adapter against synthetic inventory in an isolated PGlite database.

| Action | Source / mirror | Naive differences | Confirmed drift | What changed |
| --- | --- | ---: | ---: | --- |
| Open the page | 12 / 12 | 0 | 0 | Both sides start at revision 0. |
| Save row | 9 / 12 | 1 | 0 | The mirror still owes only revision 0. |
| Drop next | 9 / 12 | 1 | 1 | The checkpoint advances to 1 without the payload. |
| Heal A-17 | 9 / 9 | 0 | 0 | The adapter rechecks the key and restores its expected value. |

**A harder case** — Reset, save 9, drop it, then save 12 before healing. Now both visible rows say 12. The naive count is zero, but the checkpoint still requires 9. Heal restores 9 and **Apply next** delivers 12. [Executable regression](../web/tests/sandbox.spec.js)

The [orders viewer](https://prahilbhowmik.github.io/DriftGuard/#demo) replays a six-phase trace from a separate PostgreSQL and embedded Debezium pipeline. Run that stack with [Docker Compose and Python](../README.md#run-the-acceptance-demo) to exercise logical replication, restart recovery and tombstones. The [56-second sandbox film](https://prahilbhowmik.github.io/DriftGuard/#sandbox-video) covers the browser path.

## Eight lifecycle stages

| Stage | How the entrant used Codex | Inspect the result |
| --- | --- | --- |
| Understand | The entrant supplied the CDC failure cases. Codex traced order 42 through payment, lag and loss and illustrated why identical visible values can require different actions. | [Illustrated report](../output/pdf/driftguard-illustrated-report.pdf) and [trace assertions](../tests/test_trace.py) |
| Plan | Bounded the first experiment to one order per transaction, an exact PostgreSQL comparison and a second schema. This made checkpoint correctness testable before attempting range checksums or a Parquet sink. | [Scope](../README.md#first-slice-boundaries) · [Deployment planning](https://github.com/PrahilBhowmik/DriftGuard/commit/d6f51fd) |
| Build | Codex edited Java and SQL, built the containers and traced capture through the inbox. Independent history survives a dropped delivery. A later trigger adapter registers existing tables without custom markers in application writes. | [Worker](../capture/src/main/java/Capture.java) · [Orders SQL](../db/init.sql) · [Adapter](../install/driftguard.sql) |
| Test | Ran configuration and trace assertions, Compose acceptance, SQL integration and Playwright. Tested dropped inserts, missed deletes, superseded repairs, restart, rollback, composite keys and tab isolation. | [Pipeline cases](../test_pipeline_edges.py) · [Adapter cases](../tests/own_tables.sql) · [Browser tests](../web/tests) |
| Review | Code inspection found a fixed demo password in the early preview. Codex replaced it with a generated local value and verified repeat setup preserves it. Browser diagnostics later caught fallback decoding failures and a navigation race. | [Setup](../setup_demo.py) · [Regression](../tests/test_setup.py) · [Review trail](#review-and-verification) |
| Document | Codex produced the report, installation steps, and original screen recordings with synthesized narration and English captions. The installation film uses the published installer with a non-superuser owner on a disposable PostgreSQL 16 database. | [Guide](https://prahilbhowmik.github.io/DriftGuard/guide.html) · [Installation film](https://prahilbhowmik.github.io/DriftGuard/#installation-video) · [Product film](https://prahilbhowmik.github.io/DriftGuard/#video) |
| Ship | Published the downloadable orders demo and table adapter, then added browser-side PostgreSQL to GitHub Pages. Tab isolation lets visitors drop events without affecting other sessions or needing a cloud account. | [Orders release](https://github.com/PrahilBhowmik/DriftGuard/releases/tag/v0.2.0) · [Adapter release](https://github.com/PrahilBhowmik/DriftGuard/releases/tag/v0.3.0) · [Sandbox](https://prahilbhowmik.github.io/DriftGuard/sandbox.html) |
| Automate | GitHub Actions builds the stack, records a fresh trace, restarts capture, installs the adapter twice and runs Chromium. Deployment depends on acceptance success. Failed jobs collect logs and stop services. | [Workflow](../.github/workflows/acceptance.yml) · [Run history](https://github.com/PrahilBhowmik/DriftGuard/actions) |

## Model and reasoning effort

| Milestone | Recorded model / effort | Capability choice and evidence |
| --- | --- | --- |
| Dec 6–7 · Pipeline, CI, viewer and overview | GPT-6-based Codex. Exact variant and effort unavailable. | Reasoned through transaction ordering, then used real WAL capture and restart tests to validate it. Browser checks covered trace playback. [1c22cc2](https://github.com/PrahilBhowmik/DriftGuard/commit/1c22cc2) · [979d175](https://github.com/PrahilBhowmik/DriftGuard/commit/979d175) · [e680263](https://github.com/PrahilBhowmik/DriftGuard/commit/e680263) · [6c685f1](https://github.com/PrahilBhowmik/DriftGuard/commit/6c685f1) · [90643ee](https://github.com/PrahilBhowmik/DriftGuard/commit/90643ee) · [3c9ad52](https://github.com/PrahilBhowmik/DriftGuard/commit/3c9ad52) · [b1aa72f](https://github.com/PrahilBhowmik/DriftGuard/commit/b1aa72f) |
| Dec 12 · Adapter and installation film | Exact variant and effort unavailable. | Used database integration tests for schema and transaction behavior. Downloaded the public SQL asset, compared it to source and recorded real psql output. [4758ec2](https://github.com/PrahilBhowmik/DriftGuard/commit/4758ec2) · [5bb6f4f](https://github.com/PrahilBhowmik/DriftGuard/commit/5bb6f4f) |
| Dec 17 · Sandbox and films | `gpt-6.3-astra` · effort unavailable | Used Codex to integrate PGlite, record Chrome, synchronize narration with FFmpeg and debug browser decoding. Playwright checks the resulting behavior. [ad3f9e6](https://github.com/PrahilBhowmik/DriftGuard/commit/ad3f9e6) · [3ffc707](https://github.com/PrahilBhowmik/DriftGuard/commit/3ffc707) · [f7e743e](https://github.com/PrahilBhowmik/DriftGuard/commit/f7e743e) · [21fd4ff](https://github.com/PrahilBhowmik/DriftGuard/commit/21fd4ff) |
| Dec 17 · Submission audit | `gpt-6.3-astra` · effort unavailable | Checked the [published criteria](https://www.geeksforgeeks.org/build-with-codex-access-code#challenge), repository visibility, releases and hosted results. Replaced the stale pending-release section with public evidence. [Pack history](https://github.com/PrahilBhowmik/DriftGuard/commits/master/docs/codex-evidence.md) |

The available records do not establish model switching or effort comparisons. The work concentrated reasoning on the checkpoint boundary, atomic registration and repair under newer queued writes. Repeatable checks handle row counts, playback, route navigation and release verification.

## Review and verification

- **Database correctness.** The trace test expects naive/aligned counts of 1/0 during lag and 1/1 after loss. The [acceptance script](../demo.py) verifies repair, a second no-op repair and deletion. The adapter suite also checks disabled triggers and changed schemas.
- **Browser reliability.** Forced MP4 failure exposed VP9 decoding errors. The replacement VP8 files played and sought successfully. Frame timing was corrected to 56 seconds. A [failed CI run](https://github.com/PrahilBhowmik/DriftGuard/actions/runs/50098126772) read pause state before navigation completed. The [fix](https://github.com/PrahilBhowmik/DriftGuard/commit/21fd4ff) waits for the old player to disappear and retains the pause assertion. [Passing rerun](https://github.com/PrahilBhowmik/DriftGuard/actions/runs/50098975507)
- **Verification environment.** All 17 Playwright tests passed in local Windows Chrome. Hosted Ubuntu acceptance passed at `21fd4ff`. Signed-out Chrome verified all three films in both formats at 360 px, including caption loading, audio decoding and seeking. The submission audit reran both Python unit tests and the public save, drop and heal flow.
- **Scope.** The orders demo enforces one order mutation per transaction. The trigger adapter supports multi-row revisions per registered table. Repair targets the managed mirror. External same-database sinks supply a source revision for comparison. Exact comparison can scan the full table. Range-checksum benchmarks and automatic root-cause classification remain future work.
