---
date: 2026-12-07
author: claude-orchestrator
type: decision
card: TW13
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/cli/src/commands.ts
  - packages/cli/test/twin-ask.test.ts
supersedes: none
---

**What.** `engram twin ask ... --as sam` is refused as a usage error (exit 2, before the log opens), naming `person:sam`; the head line now says how the evidence reached the asker ("1 item of evidence, shared with you by grant until <date>", or per way when there are several).

**Why.** Review finding 7: the twin is read as the asker, so a bare id asked as an actor named `sam`, which holds no grant and no membership, and the answer was a refusal that looked like the person's silence. A warning was the alternative; refusing costs nothing and cannot be missed in a script.

**Result.** Only this command checks the form; other commands keep their `--as` handling.

**Consequence.** None beyond the card.
