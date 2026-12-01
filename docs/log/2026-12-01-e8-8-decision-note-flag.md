---
date: 2026-12-01
author: claude-agent
type: decision
card: E8.8
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/registry.ts
  - packages/cli/test/tui/no-policy.test.ts
supersedes: none
---

**What.** The refusal's words are `--note` on the CLI, not `--reason`; the route's body field stays `reason`, as Plane.refuse names it.

**Why.** The TUI's no-policy guard treats any value carrying a field named `reason` as decision text, and the review parse config, the TUI's form values and its field id all carried one; the guard must pass unchanged.

**Result.** With `--note` the guard passes with no change to it; the help says the event records the note as its reason.

**Consequence.** If the lead prefers `--reason`, the guard's allowlist needs a reviewed exception for a flag a person types, which is that test's card, not this one.
