---
date: 2026-12-03
author: claude-agent
type: failure
card: RN2
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/src/durable/run.ts
  - packages/runner/test/durable.test.ts
supersedes: none
---

**What.** The first durable runs faulted every session task: "Value contains a symbol key and is not strict JSON".

**Why.** The task committed the session's row object as its outcome, and a row carries symbol keys somewhere in the objects it is built from (not traced further), which Pi Durable's storage refuses; JSON.stringify drops them, so the journal never saw them.

**Result.** 9 of 13 tests in `durable.test.ts` failed. The outcome now holds `JSON.parse(JSON.stringify(row))`, the row exactly as results.jsonl and events.jsonl write it, so its bytes are the same either way; all 13 pass.

**Consequence.** Rows enter the checkpoints already in their written form, so a row from a checkpoint and a row from a session in the same invocation take the same path.
