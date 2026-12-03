---
date: 2026-12-03
author: claude-agent
type: decision
card: E8.7
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/findings.ts
  - docs/decisions/XXXX-lint-findings-as-a-projection.md
supersedes: none
---

**What.** A finding is open until a later allowed write, update, promote, retire or evict of its item answers it, whatever the change; a later finding of the same lint on the same item restates it, and the later one is the open one.

**Why.** The card asked for "resolved" as a projection, not a flag (ADR 0053's pattern). A finding is about the version the lint read; the next lint judges the new version exactly, so a second, lint-specific rule of which change answers which lint would duplicate the lints.

**Result.** A refused resolve (a deny) leaves its finding open; a grant change also answers a finding, and the next lint restates it if it still holds. Cost if wrong: a finding can leave the list after an unrelated change until the scope is linted again.

**Consequence.** ADR XXXX, decisions 1 and 2.
