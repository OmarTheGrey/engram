---
date: 2026-12-08
author: claude-agent
type: finding
card: TW47
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/policy/identifiers.ts
  - packages/core/test/unit/policy/identifiers.test.ts
  - "make test-one T=packages/core/test/unit/policy/identifiers.test.ts"
supersedes: none
---

**What.** An independent review of card TW47's branch found that the Aadhaar row matched a UUID's last group when the group before it ended in a hex letter (`a71f-234567890124`), and a run after an underscore, though the file's header said it did not; and that the NRIC tests covered only the S and M series.

**Why.** The lookbehind refused a hyphen only after a digit, and underscore was in neither bound.

**Result.** The row is now bounded against a hyphen or underscore before it and an underscore after it; three such runs and one valid and one wrong-letter number of each of the T, F and G series are tested. The policy unit tests pass, 1,066.

**Consequence.** With the option absent nothing changes. The byte-for-byte claim rests on `guardRulesFor` returning the guard's own rule table and its existing tests passing unchanged, not on a corpus-wide comparison.
