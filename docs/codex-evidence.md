# Codex evidence pack

DriftGuard tests whether an order shown as pending is correct for the sink's checkpoint. The entrant supplied the project concept, fault scenarios and deadline. Codex helped refine the comparison boundary, implement the pipeline and run the acceptance scenario.

## Lifecycle record

The organizer names Understand and Automate on the public rules page. The six intervening labels below are working labels pending the workshop rubric. [Challenge rules](https://www.geeksforgeeks.org/build-with-codex-access-code#challenge)

| Stage | Codex work and evidence | Status |
|---|---|---|
| Understand | Traced one order through healthy lag and a lost update. Both show pending. The checkpoint changes the verdict. [Illustrated report](../output/pdf/driftguard-illustrated-report.pdf) | Documented |
| Design | Consulted Postgres and Debezium documentation. Chose independent source history and a Postgres sink so the as-of comparison could be tested before adding Parquet. [Schema](../db/init.sql) | Implemented for orders |
| Plan | Sequenced the December 21 demo around lag, loss and verified repair. Deferred cached range hashes until an exact baseline exists. [Scope](../README.md#first-slice-boundaries) | First milestone implemented |
| Build | Used repository edits and a containerized Java build to connect embedded Debezium to real Postgres WAL. [Capture worker](../capture/src/main/java/Capture.java) | Commit 1c22cc2 |
| Test | Ran the same acceptance script twice, including after worker recreation with retained offsets. Both runs verified lag, loss, repair, repeat repair and delete. [Executable assertions](../demo.py) | Passed locally |
| Debug | Worker startup reported a missing SLF4J binder. Changed the binding to 1.7.36, rebuilt and observed streaming logs and a passing rerun. [Dependencies](../capture/pom.xml) | Verified locally |
| Deliver | README provides the two-command setup. Package tracked files with git archive. [Run instructions](../README.md#run-the-acceptance-demo) | Local packaging; public release pending |
| Automate | A GitHub Actions job builds a fresh stack and executes the same assertions on pushes and pull requests. [Workflow](../.github/workflows/acceptance.yml) | Configured; hosted run pending |

## Model and reasoning effort

The build used Codex. The exact UI model selection and reasoning-effort setting for the earlier design, implementation and debugging sessions are unverified. No retrospective settings are claimed. For each subsequent session record the displayed model, effort, reason for choosing it, work product and run or commit reference. A screenshot or export showing the selection can substantiate the entry.

## Submission status

December 21, 2026 is the project target. The official deadline is one month from the entrant's workshop date. Confirm that date and the workshop's eight stage names before submitting. Remaining evidence includes a public repository URL, a published runnable release, the first hosted CI run and model-setting records.
