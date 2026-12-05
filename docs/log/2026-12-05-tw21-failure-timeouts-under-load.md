---
date: 2026-12-05
author: claude-orchestrator
type: failure
card: TW21
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/cli/test/doctor.test.ts
  - packages/cli/test/setup.test.ts
  - packages/cli/test/tui/line.test.ts
  - "pnpm exec vitest run --project @engram/cli --project @engram/mcp --project @engram/server --project @engram/ingest --project @engram/core --project scripts"
supersedes: none
---

**What.** The run of six vitest projects together on card TW21's branch failed 18 tests, none of them the card's.

**Why.** The brief asks for whole projects; several cards were being built on the same machine at once.

**Result.** Every failure was a timeout or a locked file under load: doctor's checks (30 s), the embedded Postgres setup cases, the Letta writes of the TUI's line mode and full screen, and EBUSY when a temporary folder was removed. Run alone, the seven files passed (77 and 119 tests); `make test-invariants`, the acceptance test and the card's own files passed in the full run.

**Consequence.** Nothing changed in the code; the timeouts are the machine's, not a regression.
