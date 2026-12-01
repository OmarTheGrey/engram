---
date: 2026-12-01
author: claude-agent
type: decision
card: RD2
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/visible.ts
  - packages/core/test/counterexamples/refusal-disclosure.test.ts
supersedes: none
---

**What.** Besides the retire reason, the promotion event shown to a member of the source scope carries `item_id` null when the viewer may not ask for the new version by id.

**Why.** The finding named the retire reason, but the promotion event beside it, shown to the same viewer because it left a scope the viewer reads, names the successor in `item_id`: hiding the reason alone would close nothing in the timeline.

**Result.** The test that omar's timeline names the successor nowhere fails without it. Only an allowed promotion across scopes whose new version is projected is affected; an erased id stays shown to its scope's members (ADR 0010).

**Consequence.** The inspector and the TUI show no item link on such an event.
