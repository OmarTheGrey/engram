---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV32b
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/visible.ts
  - packages/core/test/unit/visible.test.ts
  - packages/server/test/governance.test.ts
supersedes: none
---

**What.** The review found that a server started `--as person:alice` showed Alice, no auditor, everyone's recorded membership changes on `POST /events`, to her model key too. The history route answered her correctly.

**Why.** A governance event names no scope and its actor is whoever started the process, so the timeline's exemption for an event's maker applied. The recorder is no maker of what it found in a file.

**Result.** Core decides: a membership change is its subject's on the timeline, and nobody's when its record does not read back. A policy change stays its recorder's. The timeline, the attestations, the diff and the audit statement follow the one predicate; tests of each failed first, and a real server over HTTP now answers Alice nothing of Bob.

**Consequence.** An exemption for an actor's own events is read again for each event a process records about others.
