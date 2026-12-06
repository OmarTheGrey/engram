---
date: 2026-12-05
author: claude-orchestrator
type: change
card: TW40
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/bench/consent-counts.test.ts
  - packages/core/test/unit/plane/consent-cross-handle.test.ts
  - packages/core/test/unit/plane/consent-review.test.ts
  - packages/cli/test/consent-erase.test.ts
  - docs/decisions/0052-consent-declaration-and-topic-matching.md
  - research/results/MANIFEST.md
supersedes: none
---

**What.** Card TW40's review fix pass, rebased onto main at 01f70437, closes F1 to F11: the withdraw next line names no command; declared opt-outs judged last; two-handle staleness tested; topics sealed under shred; agent marks, bound and seen notices; whole-word notes; plane-made windows; bundle version 3; the table register's test; the sixth act.

**Why.** The review's findings, each with its own entry.

**Result.** Pilot-run code edited: `policy/evaluate.ts`, `policy/consent.ts`, `plane/consent.ts`, `plane/promote.ts`, `plane/offboard.ts`, `plane/export.ts`, `plane.ts`, `index.ts`, `dogfood.ts`, `crypto/sealed.ts`, `receipt.ts`, `portable.ts`, `side-tables.ts`, `db/migrate.ts`, `server/src/routes.ts`, `contract.ts`, `app.ts`. Registered bytes: fourteen named rows rerun at 328ea7c8; eleven equal MANIFEST, `h2-frontier-axes` among them (176 minutes, alone); `h1-leakage` 6b56d6ca, `h3-erasure-residue` d7ce3c0f and its shred row c8deecc7 moved.

**Consequence.** ADR 0052's amendment is rewritten; ADR 0065 gains the sixth act.
