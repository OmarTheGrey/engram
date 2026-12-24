---
date: 2026-12-24
author: claude-orchestrator
type: finding
card: GV6
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/bench/guard.ts
supersedes: none
---

**What.** Card GV2's guard harness now records `durability` in both hosts' info whatever the flags: "full" when `--durability` is not given.

**Why.** Card GV6 added the key so research/scripts/durability.py can tell which mode a samples file holds.

**Result.** The samples header's identity gains a key from this card on. No committed result depends on it today, and the guard-harness test passes.

**Consequence.** A later comparison of a samples file's identity against one written before card GV6 sees the extra key; it is not a change of configuration.
