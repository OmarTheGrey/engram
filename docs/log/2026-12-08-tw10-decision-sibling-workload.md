---
date: 2026-12-08
author: claude-orchestrator
type: decision
card: TW10
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - fixtures/workspaces/twin/profile.json
  - fixtures/workspaces/twin/workload.json
  - packages/ui/test/workspace.ts
  - packages/ui/test/twin.test.ts
supersedes: none
---

**What.** The profile's facts live in a sibling workload, `fixtures/workspaces/twin/profile.json`, built by `twinProfileWorkspace`, not in `workload.json`.

**Why.** The card names this risk. `workload.json`'s person lane, its profile counts (one confirmed, no guesses) and its grants are pinned by `packages/ui/test/twin.test.ts`, the first describe of `test/e2e/twin.e2e.test.ts` and `test/e2e/who-can-read.e2e.test.ts`. Five facts, two guesses and two grants added there would change every one of those cases.

**Result.** The sibling runs under the same twin profile in the same folder: five facts dana stated (two granted to sam), two guesses her agent wrote, one note, and sam's own fact. The existing cases pass unchanged.

**Consequence.** A later twin screen card can extend the sibling, which nothing else pins.
