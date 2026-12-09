---
date: 2026-12-08
author: claude-orchestrator
type: decision
card: TW16
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/approvals.ts
  - packages/core/src/plane/ask.ts
  - packages/core/test/unit/plane/ask-owner.test.ts
supersedes: none
---

**What.** The owner's queue shows a question to its owner alone (`ask: { asker, question, held }`); another member of the scope is not shown it. The asker's `Plane.asks` shows its words, whom it asked, a state (pending, answered, declined, expired, closed), the answer's item and grant end, and a decline's reply.

**Why.** ADR 0063 decision 10: the question is shown to the owner only when the asker sends it. An expiry reads the same recorded or not, with `closed_at` its `expires_at`, so the list never tells whether anyone swept it, and an ask of a person no one holds reads as one of a person who exists.

**Result.** The "no oracle" case compares the two worlds after the ask and after its expiry.

**Consequence.** A decline's reply is the owner's words to the asker; the CLI help says so.
