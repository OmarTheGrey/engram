---
date: 2026-12-01
author: claude-agent
type: failure
card: E9.13
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - fixtures/mutants/I4-rebuild-skips-first.json
supersedes: none
---

**What.** The mutation audit's rebuild mutant no longer applied: `rebuild` now projects the stored events, so its find string is gone.

**Why.** Card X16 pins exact lines of `events.ts`.

**Result.** The mutant was rewritten against the new loop; the audit's row was rerun (see the guard measurement).

**Consequence.** Nothing.
