---
date: 2026-12-03
author: claude-agent
type: decision
card: RN2
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - docs/deps.md
  - packages/runner/package.json
supersedes: none
---

**What.** `@earendil-works/chord` 1.3.0 is a direct dependency of `packages/runner`, with its own `docs/deps.md` row.

**Why.** Every Pi Durable call takes a chord `Context`, and the only value of one (`BACKGROUND_CONTEXT`) is exported by chord, which pnpm's strict layout does not let the runner import through pi-durable. A hand-made object satisfying the interface would depend on chord's internals.

**Result.** chord 1.3.0 (MIT) entered the lock with pi-durable in this card, as its dependency (`docs/log/2026-12-03-rn2-decision-pin-pi-durable.md`); making it direct adds no further package. It is imported only under `packages/runner/src/durable/` and `durable.test.ts`. `engram doctor`'s pi pin check reads only `pi-*` names and still answers ok.

**Consequence.** A pi bump moves chord with pi-durable.
