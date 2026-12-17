# Codex evidence pack

DriftGuard verifies whether the sink contains the order state due at its checkpoint. An order showing “pending” can be correct while capture lags and wrong once the sink processes the payment revision. The entrant supplied the problem, fault scenarios and December 21 demo target.

| Stage | Decision or activity | Inspect or reproduce |
|---|---|---|
| Understand | Followed one payment through normal delivery, lag and a dropped update. Defined a false alarm as a key flagged despite matching its checkpoint. | [Illustrated report, pages 1–2](../output/pdf/driftguard-illustrated-report.pdf) |
| Plan | Scoped the first release to one order mutation per transaction. Selected Postgres for the sink and an exact comparison so the core claim can be tested before optimizing range checksums. | [Scope and limitations](../README.md#first-slice-boundaries) |
| Build | Used Codex repository edits, Maven and Docker to connect embedded Debezium to Postgres WAL. Added independent history, a durable inbox, a monotonic checkpoint and versioned deletes. | [Capture worker](../capture/src/main/java/Capture.java) and [SQL](../db/init.sql), commit `1c22cc2` |
| Test | Ran the live acceptance scenario twice, including after worker recreation with retained offsets. A paused sink passed aligned comparison, a dropped payment failed it, repair restored agreement, repeat repair made no change and deletion left a tombstone. | [Executable assertions](../demo.py); run `python demo.py` |
| Review | Inspected Compose, capture, SQL and CI for release readiness. Found a fixed database password in the original local preview. Replaced the default with a locally generated secret. Checked that repeat setup preserves it. Source and sink still share the demo database role. | [Provisioning](../setup_demo.py), [regression test](../tests/test_setup.py) and [Compose configuration](../compose.yaml) |
| Document | Produced a diagrammatic walkthrough, setup and inspection instructions, and agent guidance for changes to reconciliation. | [Report](../output/pdf/driftguard-illustrated-report.pdf), [README](../README.md) and [AGENTS.md](../AGENTS.md) |
| Ship | Packaged the tracked project as a local source release with the report, evidence pack, tests and setup instructions. The release runs with Docker Compose and Python 3. | Extract the ZIP and follow [Run the acceptance demo](../README.md#run-the-acceptance-demo). Public release pending. |
| Automate | Configured GitHub Actions to test local setup, build a fresh Compose stack, run the integration assertions, show service logs on failure and stop the stack. | [Acceptance workflow](../.github/workflows/acceptance.yml) and [passing hosted run for e680263](https://github.com/PrahilBhowmik/DriftGuard/actions/runs/47681452530). |

## Model and reasoning effort

For the own-table installation film, Codex downloaded the published v0.3.0 SQL asset through the public guide and checked it against the repository installer. It used a disposable PostgreSQL 16 instance, a non-superuser table owner, and an inventory table with synthetic rows. The recording shows actual psql output from installation, registration, healthy lag, apply, a deliberately dropped queued update and verified repair. The guide links to the separately captioned film. [Watch the installation](https://prahilbhowmik.github.io/DriftGuard/#installation-video)

The v0.3 onboarding milestone added a PostgreSQL-native adapter for existing tables. Codex used SQL implementation, Docker integration tests, and a public installation guide. A trigger-based adapter allowed atomic bootstrapping and per-table transaction checkpoints without requiring application writers to emit the demo's custom markers. The orders-specific Debezium worker remains a separate demonstration. The integration scenario installs twice, registers two independent tables, tests a composite key, rollback, key changes, deletion markers, external sink comparison and idempotent repair. [Installer](../install/driftguard.sql) · [Acceptance SQL](../tests/own_tables.sql) · [User guide](../web/public/guide.html)

The product demonstration is an original Chrome screen recording of the orders walkthrough, narrated with a locally synthesized voice. Its English captions follow the narration. The browser suite checks playback, seeking, caption availability and pausing when the viewer leaves the video page. [Watch the demonstration](https://prahilbhowmik.github.io/DriftGuard/#video)

The product-page redesign adds an overview and an original source/sink illustration. Route coverage checks the demo and setup entry points, the mobile layout and existing deep links alongside the playback and pipeline checks.

The interactive milestone adds a public trace viewer and a local following mode. The CI workflow records a fresh database trace, checks dropped inserts, missed deletes, reinsertions and superseded repairs, restarts capture and runs Chromium tests before deploying the public viewer. [Browser tests](../web/tests/demo.spec.js) · [Pipeline edge cases](../test_pipeline_edges.py)

Codex was the coding agent. The session identifies the agent as GPT-6-based. The exact selectable model variant and reasoning-effort setting for each earlier session were not recorded. No model switching or effort comparisons are claimed.

| Work | Capability used | Why it fit |
|---|---|---|
| Design the comparison boundary | Documentation lookup and technical reasoning | PostgreSQL history and checkpoint semantics determine whether an alert is valid. |
| Implement and debug capture | Workspace editing, container builds, logs and end-to-end execution | An actual logical replication stream exposes offset, dependency and restart issues that a mock cannot exercise. |
| Explain the mechanism | PDF generation and rendered-page inspection | The same order can be followed through two different checkpoints. |
| Prepare a release | Git inspection, review, packaging and executable checks | The repository and the downloadable artifact can be checked independently. |

For future milestones, record the model and effort displayed at the time alongside the task, reason for that choice, commit and observed result.

## December 17 · Live PostgreSQL sandbox

### Product walkthroughs

Codex (gpt-6.3-astra, effort unavailable) recorded the public sandbox with Chrome, synchronized synthesized narration and captions, and edited the product overview with FFmpeg. The recording shows the mirror at nine units when the checkpoint expects seven, then the verified repair. The homepage links the three recordings directly. VP8 replaced VP9 after fallback decoding failed in Chrome. A range-capable test server lets Playwright verify seeking as well as playback. All 17 tests passed in local Windows Chrome, including forced MP4 failure on all three routes. Find the commit with `git log --grep="Publish narrated sandbox"`.

Playback verification in signed-out Chrome found an extra three seconds from frame rounding. Codex rebuilt the sandbox film using millisecond capture timestamps, checked the frames at 14, 24, 35 and 46 seconds, and added a duration assertion for the 56-second recording.

GitHub Actions run 50098126772 exposed an asynchronous hash navigation race. Codex added a check that the outgoing film is hidden before asserting that playback has stopped, preserving both requirements.

### Browser database

Codex (gpt-6.3-astra, effort unavailable) integrated PGlite, packaged the adapter from its fresh-install SQL branch and exercised the UI with Playwright. A tab-local database avoids a shared cloud login and isolates destructive demo actions. A hosted Debezium worker would require separate infrastructure. The existing Compose stack covers that capture path.

On Windows, all 13 Chrome tests passed with `npm test` in `web`, including missed inserts and deletes, repair with a newer revision queued, reset, invalid input, tab isolation, narrow layout and failed download recovery. The generated SQL also passed `tests/own_tables.sql` in Node with PGlite after omitting the psql directive. The milestone commit is searchable with `git log --grep="Launch live PostgreSQL sandbox"`.
