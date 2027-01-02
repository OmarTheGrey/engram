---
date: 2027-01-02
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - test/e2e/govern-review.e2e.test.ts
  - packages/ui/src/rules.ts
  - packages/cli/test/tui/no-policy.test.ts
supersedes: none
---

**What.** Three browser tests of the console's review failed: two answered the page's events themselves, whole and with no counts, and one held a refresh to one call. So did the guard that lets no decision text be anything but drawn.

**Why.** The suites had not run on the branch since the pages ask for counts. The matching of held writes stood in the view package, which that guard covers.

**Result.** The tests now answer as the server does: a page by its filter, order and limit, with the counts of all. The 20,000 events are drawn, walked and filtered as before, once the rest is asked for. The matching moved beside the grouping by rule, in the console.

**Consequence.** No check was loosened. The refresh asks for its counts once.
