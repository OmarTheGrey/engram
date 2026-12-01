---
date: 2026-12-01
author: claude-agent
type: decision
card: ADRC
chapter: design
pillar: plane
hypothesis: none
evidence:
  - docs/decisions/0047-by-id-read-and-scope-list.md
  - docs/decisions/0042-verified-actors.md
  - docs/tasks/KITSRC.md
  - packages/kit/README.md
  - docs/tasks/lead-decisions.md
supersedes: none
---

**What.** By the lead's answer "Kit refuses non-model keys", a framework kit refuses a credential whose source is not `model`; ADRs 0047 and 0042 each gain a dated amendment naming the other, and card KITSRC is written for the code.

**Why.** Card ADRC's question 2 (pair R3, finding F2): ADR 0047 fixes a kit's source at `model`, ADR 0042 uses the credential's, so a kit with a user-sourced key wrote as `user`.

**Result.** Both decisions stand and meet through the refusal, as `engram mcp --server` already does (`modelSourced`, card E8.8). The kit README now says what holds once card KITSRC is built and, until then, to give a kit only a model-sourced key. The backlog row points to the card. No code changed.

**Consequence.** Card KITSRC builds the check, test first.
