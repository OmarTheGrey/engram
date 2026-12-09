---
date: 2026-12-08
author: claude-orchestrator
type: change
card: TW15
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/tag/src/twin.ts
  - packages/tag/test/twin-answer.test.ts
  - research/configs/crosswalk.json
  - "make test-one T=packages/tag/test/twin-answer.test.ts"
supersedes: none
---

**What.** Card TW15's review fix pass (verdict: merge after fixes) closed every finding: 1 and 2, citations in the array alone or only inside `[inference]` sentences no longer escape the refusal, and sources and the stamp come from inline citations only; 3 and 4, model text is NFKC-normalised and stripped of format characters, so zero-width, fullwidth and bidi lookalikes fake no citation; 5, a refusal ignores a display name and its label ("An AI system sent this reply about dana.") asserts no twin exists; 6, grouped citations split. C55 reworded.

**Why.** The independent review's probes reached each one.

**Result.** 21 acceptance tests pass, four new, two amended (the refusal's label and name). Pilot-run code edited: none beyond `packages/tag/src/index.ts` before. Registered bytes: none moved; `tag.ts` and `tools.ts` keep their hashes; only `h1-crosswalk.json` moved.

**Consequence.** Rebased onto a923cb83.
