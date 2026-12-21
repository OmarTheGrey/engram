---
date: 2026-12-21
author: claude-orchestrator
type: failure
card: GV31
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/disclosure.ts
  - packages/server/test/noninterference.test.ts
supersedes: none
---

**What.** The third review found the kept patterns loose: the gate's refusal clauses allowed any text up to a semicolon (`[^;]*`), so a count hidden inside a clause passed.

**Why.** The second pass pinned which clause may differ, not what each clause may hold.

**Result.** Each clause is written from the gate's own words, its parts from word lists (classes, sources, levels) and grammars (a UUID, a scope id, a policy id), and the writer's and the item's ids filled from the request (`{actor}`, `{item}`, `{scope}`, and `{plan}`, a minted key's own plan). A test refuses `[^;]*`, `.*`, `\S+` and `\w+` in a kept pattern. The new setups added two clauses the pattern then refused, the gate's source refusal and a minted key's tail, each pinned.

**Consequence.** A new refusal clause of the gate fails the property until its words are added.
