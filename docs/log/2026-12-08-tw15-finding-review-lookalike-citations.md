---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW15
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/tag/src/twin.ts
  - packages/tag/test/twin-answer.test.ts
supersedes: none
---

**What.** Review findings 3 and 4: a fake id hidden by a zero-width space, or written in fullwidth brackets, survived in prose, gaps and conflict notes as a citation lookalike, and a bidi override (U+202E) survived in prose and gaps.

**Why.** `ID_SHAPED` is ASCII only, and the one-line cleaner dropped control characters (Cc) but not format characters (Cf).

**Result.** Model text is NFKC-normalised and stripped of every format character before citations are read: a disguised id outside the evidence is removed, the same disguise around an evidence id is read as that citation, and bidi controls are dropped (one test per disguise).

**Consequence.** NFKC also folds other compatibility characters in a model's prose, a small change of its words accepted for one reading of citations.
