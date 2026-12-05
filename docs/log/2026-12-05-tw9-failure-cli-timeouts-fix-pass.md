---
date: 2026-12-05
author: claude-orchestrator
type: failure
card: TW9
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/cli/test/doctor-review.test.ts
  - packages/cli/test/doctor.test.ts
  - packages/cli/test/operator-key.test.ts
  - packages/cli/test/tui/access.test.ts
  - "pnpm exec vitest run --project @engram/cli"
supersedes: none
---

**What.** In the review fix pass's whole run of the CLI project, four files failed, none of them the card's.

**Why.** Other cards' agents were running their suites on the same machine.

**Result.** Three cases hit the 30-second timeout (doctor's checks twice, the operator key's doctor case) and one hit EBUSY removing a Letta store's SQLite file under the terminal interface's access test. Run alone, the four files passed (109 tests); the rest of the project passed in the whole run (1,572 tests).

**Consequence.** Nothing changed in the code.
