---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV32b
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/test/leakage-kit.ts
  - packages/server/test/noninterference-kit.ts
  - packages/server/test/noninterference.test.ts
  - research/configs/leakage.json
supersedes: none
---

**What.** The leak suites and the noninterference kit passed over the leak the review found. Both recorded every governance event as `process:engram`, which no suite probes as.

**Why.** The leak needs the recorder to be the asker, which is what `engram serve --as` makes common. A suite whose recorder is never a probed actor cannot see it.

**Result.** The canary workspace now holds a fifteenth canary, a scope named in a colleague's membership changes, each recorded by a process one of the four probe actors started. On the code before the fix it failed for all four, over HTTP and through the agent profile's tools. The noninterference kit's asker is now its workspace's recorder, and before each hidden act that process records another actor's change; both modes failed before the fix.

**Consequence.** A new kind of event is probed as every identity it can carry.
