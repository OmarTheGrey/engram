---
date: 2026-12-01
author: claude-agent
type: decision
card: ADRC
chapter: design
pillar: plane
hypothesis: none
evidence:
  - docs/decisions/0019-monorepo-tooling.md
  - docs/decisions/0013-adapter-contract-and-conformance.md
  - scripts/test/no-docker.test.ts
  - docs/decisions/consistency.md
supersedes: none
---

**What.** ADR 0019 gains an amendment (AM17) naming ADR 0013's "real stores run the same suite in CI service containers": no Docker holds.

**Why.** Pair S7: card E0.4's amendment replaced ADR 0019's own service-container sentence on the lead's instruction of 2026-10-29 but did not name ADR 0013's.

**Result.** The conformance suite runs every adapter in process, on local disk, behind a network guard (`packages/adapters/test/conformance/registry.ts`).

**Consequence.** The docker-compose services that "come with the card that adds authentication" did not follow card E8.12; a backlog row holds it.
