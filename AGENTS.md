# Working on DriftGuard

Keep the acceptance scenario reproducible on a local Docker Compose stack. The December 21 demo centers on one order whose apparent mismatch can be either ordinary delivery lag or real drift.

- Read README.md before running the workload. Use the dedicated demo database because demo.py mutates orders 42 and 43 and pauses delivery.
- Keep source history independent of the sink apply path. Compare rows and progress at a consistent checkpoint. Preserve delete tombstones and revalidate the observed key before a repair.
- For pipeline changes, build the stack and run python demo.py. Record which checks passed and where they ran. Document changes to the one-order-per-transaction constraint.
- For each substantive milestone, add a local commit and update docs/codex-evidence.md with the task, Codex capability, decision, alternative considered, and verifiable result. Record the displayed model and effort when available. Mark missing metadata explicitly.
