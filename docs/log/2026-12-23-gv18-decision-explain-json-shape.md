---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV18
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/commands.ts
  - packages/cli/test/log-cut.test.ts
supersedes: none
---

**What.** `engram explain <readId> --json` keeps printing the explanations array for every read never rolled up. For a rolled-up read it prints the route's own object: `read_id`, `explanations` (empty) and `rolled_up`.

**Why.** An array cannot carry where the rows went, and the empty array it printed before hid that. Changing every read's output to an object would break each script that reads the array, for a case only a cut log has. The object is the shape `POST /explain/{readId}` already answers. Under the lead's delegation of 2026-12-03.

**Result.** `log-cut.test.ts` checks both shapes; `explain.test.ts` still checks the array, unchanged.

**Consequence.** A script reading `engram explain --json` on a cut log checks for an object first.
