---
date: 2026-12-02
author: claude-agent
type: decision
card: RDV
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - docs/tasks/backlog.md
  - packages/cli/src/commands.ts
  - packages/cli/test/setup.test.ts
  - packages/cli/test/tui/frames-memory.test.ts
supersedes: none
---

**What.** The read's explain hint is not changed in this PR. A backlog row records it instead.

**Why.** The coordinator asked for the fix only if it was a one-line change. It is not. `logHint` builds the hint for every command. `packages/cli/test/setup.test.ts` pins a hint without actor flags while the read is given `--owner`. The TUI's memory frames show the hint verbatim. And because an explain answers only the reader who made the read, a correct hint has to carry `--as` and its members, not just `--owner`.

**Result.** A row "Read's explain hint names the actor" was added to `docs/tasks/backlog.md` under the follow-ups from card RDV. The README still writes the explain step with `--owner alice`.

**Consequence.** A later CLI card fixes the hint together with its tests and frames.
