---
date: 2026-12-06
author: claude-orchestrator
type: decision
card: TW-HANDOVER
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - docs/tasks/twin-delegable.md
supersedes: docs/log/2026-12-06-tw-handover-decision-stop-and-split.md
---

**What.** The handover is now five cards each. The lead asked on 2026-12-06 for five tasks each and kept cards TW1 to TW16. TW2 and the spare TW12 left the list; the hands-on trial was dropped. TW24, TW25, TW35 and TW42 joined, each with every dependency merged. Shady: TW46, TW23, TW37 then TW59, TW35, TW25. Mohamad: TW47, TW34, TW22, TW42, TW24. The label audit and both dogfoods stay as duties for both, outside the five, since each needs every member.

**Why.** The lead's words: "5 tasks assigneed to each, and leave tw1-16 to me give them something else". The lead noted each task's card already holds its full instructions and acceptance criteria.

**Result.** `docs/tasks/twin-delegable.md` rewritten. The lists share only append-only files: core's exports, the CLI registry, `NOTICE`, `docs/absorbed.md`. A private page of the list was published.

**Consequence.** TW20 also stays back: it changes how reads are decided.
