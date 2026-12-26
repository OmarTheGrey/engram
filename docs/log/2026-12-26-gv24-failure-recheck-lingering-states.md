---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV24
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/ui/src/App.tsx
  - packages/ui/src/console/live.ts
  - test/e2e/govern-recheck.e2e.test.ts
supersedes: none
---

**What.** After the first fixes a failed Workspace read was still shown on every other page as a server that is not answering, after it had recovered and after Refresh. The Workspace itself was blank while it loaded.

**Why.** The failure was held by the app and drawn above every page, and nothing cleared it but another Workspace read. The loading state was added to the console's own pages and not to the one the app draws itself.

**Result.** The failure is the Workspace's own and goes when one leaves it. The Workspace and an item's page load in the same words as every page. The same fault was looked for elsewhere: seven earlier pages kept a failure after a Refresh that succeeded, or said Reading beside it, and no longer do.

**Consequence.** A test fails the server under each page of the sidebar, then brings it back.
