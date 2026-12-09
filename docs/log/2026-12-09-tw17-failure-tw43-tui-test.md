---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW17
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/cli/test/tui/twin-ask.test.ts
supersedes: none
---

**What.** After the rebase one of card TW43's terminal tests failed: it injected a faulty built label and expected the screen to refuse it, but the screen now prefers the label the route carries, so the faulty one was never reached.

**Why.** Card TW43 built its screens before this card put card TW15's answer in `POST /twin/ask`, and tested its binding check through the built label, the only one there was.

**Result.** The test now shows the route's own label winning over a faulty built one; a carried label bound to another person is still refused, as the view's and the command's tests show. The other 9,165 tests of the touched projects passed.

**Consequence.** None.
