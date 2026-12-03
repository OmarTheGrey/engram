---
date: 2026-12-03
author: claude-agent
type: decision
card: E9.3
chapter: design
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0055-lint-findings-as-a-projection.md
  - packages/core/src/plane/findings.ts
supersedes: none
---

**What.** A pair finding (`contradiction`, `contradiction-nli`) closes on an allowed change to either side, and only a finding on the same pair restates it, written as a dated amendment to ADR 0055, decision 2.

**Why.** The supersede changes the earlier side; under decision 2 read literally, the finding stayed open, and a contradiction of one item with a third closed an unrelated pair's finding.

**Result.** The other side is read from the evidence (`contradicts <id>`), so a redacted reason closes as before.

**Consequence.** Consistency rows N16 to N19 record ADR 0058 against ADRs 0055, 0009, 0047 and 0005.
