---
date: 2026-12-02
author: claude-agent
type: change
card: TUI-W
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/tui/asks.ts
  - packages/cli/test/tui/asks-destructive.test.ts
supersedes: none
---

**What.** Key create and log checkpoint ask in their own words, and review approve without `--to` names "the request's target".

**Why.** Review findings TUI-W-7 and TUI-W-8. Both commands got the change of state's words, "the plane decides it and records the decision as an event", though key create makes no plane call and no event, and log checkpoint's `--out` file went unnamed. Approve without `--to`, from the palette's form, said "into its own scope", a guess; reject keeps it, since its flag's help says so.

**Result.** Key create names the actor, source, expiry and key file; log checkpoint names the log, the signing key or "unsigned (no --key)", and the `--out` file, saying when it exists. Two new tests, both failing first.

**Consequence.** No command left in `asks.ts`'s generic words misstates what it does.
