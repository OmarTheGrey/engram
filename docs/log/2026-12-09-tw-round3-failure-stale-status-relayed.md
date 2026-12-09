---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW-ROUND3
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - docs/log/2026-12-09-tw62-change-second-review.md
  - docs/log/2026-12-09-orch-tw62-finding-third-review.md
supersedes: none
---

**What.** The orchestrating session told the lead that builders were waiting on long runs when they had stopped: their background runs had ended without notice, and the agents had gone quiet.

**Why.** The session relayed each agent's last report without checking that its process was alive.

**Result.** The lead noticed: "tw19 and tw62 arent running", then "tw18 isnt running". Later, card TW62's second reviewer reported done while its 23-row reproduction job (`h3_erasure_residue` under Postgres) still ran; the process list confirmed it live, and the reviewer was resumed to finish in the foreground before its verdict was used.

**Consequence.** Before relaying that an agent is waiting or done, the orchestrating session checks the agent list and the process list; an agent's "completed" notice is not a verdict.
