---
date: 2026-12-01
author: claude-agent
type: failure
card: E8.8
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/test/tui/frames.test.ts
supersedes: none
---

**What.** A `vitest run -u` meant for the palette frames ran every project, 8,306 tests, in the background; one failed: `packages/core/test/replay/rebuild.test.ts` timed out after 40 s.

**Why.** The path filter did not apply to that run; the failing test is the known Postgres flake under load named in the addendum.

**Result.** Eight palette snapshots updated, as intended; no other snapshot moved.

**Consequence.** Snapshot updates since were run per file and checked by diff.
