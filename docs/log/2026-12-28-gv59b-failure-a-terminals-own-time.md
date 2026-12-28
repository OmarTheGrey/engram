---
date: 2026-12-28
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/perf/src/run/terminal.ts
  - packages/perf/src/run/scout.ts
supersedes: none
---

**What.** The first times taken in a real terminal were wrong in three ways.

**Why.** Each stop took about 1,036 ms: the pseudoconsole's library reports an exit a second late, to let the last output through. The first bytes after a key were taken for its drawing, and they only move the cursor. Keys sent before the interface had taken the terminal were read by the console itself, which stopped on ctrl+s.

**Result.** A stop is now asked of the system and takes about 25 ms. Bytes that draw nothing are not a drawing. A headless run finds each entry's keys and what the screen says after each, and nothing is sent before the screen says it. A program that only echoes is timed beside each key.

**Consequence.** A time from a tool is checked against a case whose answer is known before it is believed.
