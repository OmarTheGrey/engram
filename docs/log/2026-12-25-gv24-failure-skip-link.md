---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV24
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/ui/src/console/Shell.tsx
  - test/e2e/govern-review.e2e.test.ts
supersedes: none
---

**What.** The console's skip link left the page: pressing it changed the address to an anchor, which the console's hash router took for a page of its own, and the page went away.

**Why.** The address after the hash is the page here. The link was written as on a site whose anchors are free, and no test pressed it.

**Result.** A browser test pressed it and failed first. The link now moves the focus to the page's content in its click handler and never touches the address.

**Consequence.** No link in the console may be an anchor; an address no page takes now shows no page and reads nothing, so another such slip would be seen at once.
