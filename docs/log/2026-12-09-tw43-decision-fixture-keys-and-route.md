---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW43
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - fixtures/workspaces/twin/ask.json
  - packages/ui/test/workspace.ts
  - test/e2e/twin-ask.e2e.test.ts
supersedes: none
---

**What.** The e2e test makes Sam's and Dana's API keys at test time in a temporary folder, and adds an approval route for person scopes to their owner to the twin profile at test time (`twinAskWorkspace`); the fixture gains `ask.json`, the twin workload and one note of markup Dana shares with Sam.

**Why.** A committed keys file holds only scrypt hashes, so the test would need the plain keys committed too; making them per run keeps keys out of the repository. The twin profile has no approval block and is not edited before card TW30, yet Ask the person needs one. `workload.json` stays as it is, since other tests pin its lanes and counts.

**Result.** `test/e2e/twin.e2e.test.ts` and its cases are untouched.

**Consequence.** Card TW30's edit of the profile can drop the route added at test time.
