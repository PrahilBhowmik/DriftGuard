# DriftGuard deployment plan

Ship the working orders demo through GitHub Releases first. Judges can already run the real Postgres and Debezium pipeline on their own machine. Add a browser URL once the dashboard exists. The December 21 submission can use the downloadable release independently of the hosted dashboard.

## Release the runnable demo

The public repository has a successful hosted acceptance run at commit `e680263`. The check built the services and exercised the same lag, lost update, repair and delete scenario described in the README. On December 6 the repository had no published release. [Passing CI run](https://github.com/PrahilBhowmik/DriftGuard/actions/runs/47681452530)

1. On December 6–8, publish the tested orders milestone as `v0.1.0` from the exact passing commit. Attach the tested orders ZIP and its SHA-256. Link the matching README, evidence pack and CI run in the release notes. Identify Docker Compose, Python 3 and internet access for the first build as prerequisites.
2. Download the public asset anonymously, check its digest, and run the three README commands from a fresh extraction. Use a fresh Compose project name so the acceptance script gets its own database and offsets. Confirm all four result lines and a zero exit status.
3. Keep that release available throughout the sprint. Give subsequent release candidates their own tags. Link judges directly to the version that passed the final rehearsal. [GitHub Releases](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases)

## Host the interactive demo

Use one Ubuntu VM with Docker Engine and Compose. A DigitalOcean Droplet is a suitable candidate. PostgreSQL needs persistent storage and logical replication, and the Java capture worker runs continuously. Start load testing at 2 vCPU and 4 GB RAM as a sizing hypothesis. Measure memory, WAL growth and disk headroom during a complete demo before choosing the paid size. Confirm the budget and teardown date before provisioning. [Single-host Compose deployment](https://docs.docker.com/compose/how-tos/production/) · [Droplet setup](https://docs.digitalocean.com/products/droplets/getting-started/quickstart/)

| Dates | Work | Release gate |
|---|---|---|
| Dec 9–14 | Build a read-only API and dashboard for source revision, sink checkpoint, verification age and mismatched orders. Keep repair and fault injection behind a separate operator path. | Pause delivery and show healthy lag. Drop a final update and show the exact stale key after the checkpoint passes it. |
| Dec 15–17 | Deploy the tagged candidate on the VM. Point a demo hostname at its IP. Terminate HTTPS at a reverse proxy, keep Postgres and Debezium private on the Compose network, and restrict SSH to the operator. Give the dashboard a read-only database role. | An anonymous visitor can observe the demo over HTTPS. Only the operator can inject faults or heal. |
| Dec 18 | Reboot the VM and run the seeded acceptance scenario. Persist both database and capture-offset volumes. Check capture catches up, health reports freshness, and a stalled worker is visible in the UI. | CI passes on the candidate and the deployed dashboard shows lag, drift and verified recovery. |
| Dec 19–20 | Rehearse twice. Retain the prior image/tag and a coordinated pre-upgrade backup of database, offsets and deployment configuration. Test restoration on an isolated stack; use a new initialized stack and seed for an incompatible demo schema. | Rollback or clean rebuild succeeds. Verify public release links from a signed-out browser. |
| Dec 21 | Submit the verified release link. Include the live URL if it passed the hosted rehearsal. | A judge can reproduce the run from the published instructions. |

The current Compose file runs the database and capture worker only. The hosted milestone requires an HTTP service, TLS, restart policies, disk and replication-slot monitoring, and a repeatable seeded workload. Use synthetic orders. The downloadable release remains the fallback if the VM or dashboard misses rehearsal.
