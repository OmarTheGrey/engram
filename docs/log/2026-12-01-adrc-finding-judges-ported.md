---
date: 2026-12-01
author: claude-agent
type: finding
card: ADRC
chapter: limitations
pillar: research
hypothesis: none
evidence:
  - packages/runner/src/judge.ts
  - packages/bench/src/longmemeval/judge.ts
  - docs/decisions/0015-evaluation-protocol.md
supersedes: none
---

**What.** GateMem's and LongMemEval's judges are in-process ports, not upstream judges called over a subprocess.

**Why.** ADR 0015 says upstream judges are "called over subprocess with JSON on stdin and stdout"; cards B1 and B5 ported them; only MERIT and tau2 run as external processes.

**Result.** No amendment records the port.

**Consequence.** An ADR 0015 amendment by the bench lane (backlog, card ADRC section).
