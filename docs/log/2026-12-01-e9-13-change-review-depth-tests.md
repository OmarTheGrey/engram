---
date: 2026-12-01
author: claude-agent
type: change
card: E9.13
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/crypto/seal-review.test.ts
  - packages/bench/test/residue/check.test.ts
supersedes: none
---

**What.** Review findings E9.13-3, -4, -10 and -11: tests pin `secure_delete` and the WAL truncation (no wrapped key in a file log's database or WAL after a shred), the checkpoint's busy result is reported in `not_reached`, the chain verifies with live sealed events before and after another person's offboarding, and lint evidence about a shredded scope is stored without a throw; only a lint finding's evidence is sealed.

**Why.** Each mutant the review left surviving now has a test that kills it.

**Result.** The bench's shred test also asserts no wrapped key in SQLite's file or WAL.

**Consequence.** Nothing.
