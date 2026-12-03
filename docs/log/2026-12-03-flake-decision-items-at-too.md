---
date: 2026-12-03
author: claude-agent
type: decision
card: FLAKE
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/replay/items-at.test.ts
supersedes: none
---

**What.** The card's fix also covers the two properties of `packages/core/test/replay/items-at.test.ts`, which open, migrate and drop a Postgres schema per run in the same way.

**Why.** In the first loaded baseline run (the core project beside the adapters project, on main), "rebuilt-at-seq equals the incremental state after each append" timed out at 30.2 s on Postgres beside the rebuild property; it took 24.9 s in the core project run alone. The card's acceptance is three loaded core runs with no timeout, which a second flake of the same cause would fail.

**Result.** Both properties keep their seeds (2904214524, 2819892247), run counts (300 and 200 on SQLite, 60 and 40 on Postgres), arbitraries and oracles, and now assert each run starts from an empty log. The ref property's generator checks (shared refs, lineage deciding) are unchanged.

**Consequence.** The card's files list names items-at.test.ts.
