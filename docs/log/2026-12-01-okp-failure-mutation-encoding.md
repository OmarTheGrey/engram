---
date: 2026-12-01
author: claude-agent
type: failure
card: OKP
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/unit/crypto/rotate.test.ts
supersedes: none
---

**What.** The first mutation runs crashed reading vitest's output in cp1252 (`UnicodeDecodeError`).

**Why.** Python's default encoding on Windows.

**Result.** The script decodes UTF-8 with replacement; every mutant was rerun and its source restored (`git diff` clean after each).

**Consequence.** Nothing.
