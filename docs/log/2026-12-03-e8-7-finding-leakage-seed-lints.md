---
date: 2026-12-03
author: claude-agent
type: finding
card: E8.7
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/server/test/leakage-kit.ts
  - packages/server/test/leakage.test.ts
  - research/results/h1-leakage.json
supersedes: none
---

**What.** The leakage suite's seed holds no lint event, so its `findings` probe lists none and every `resolveFinding` probe answers 404.

**Why.** The probes keep the coverage check whole, but they only show that an unknown finding id tells nothing.

**Result.** The findings routes' own visibility is tested in packages/server/test/findings.test.ts and the core suite (a non-member sees none; an out-of-sight id answers as an unknown one).

**Consequence.** Backlog row "Lint events in the leakage seed".
