---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV34
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/server/test/noninterference.test.ts
  - Makefile
supersedes: none
---

**What.** `make test-invariants` never exited 0 as one command. Its fourteen core files pass in both runs (115 tests) and the MCP file passes (3). The noninterference file failed in three runs after the one gv34-failure-stale-test-and-load records, each time on other cases over embedded Postgres: two at 900 s, one when the server gave no answer for 35 s, one at 30 s.

**Why.** Other agents' Postgres suites ran on the machine. No property was contradicted: every failure is a time limit or a silent server, and the SQLite cases never failed.

**Result.** The whole file passed at its unchanged limits in the server project's run (50 tests) on the same source. The case that missed 30 s takes 13 s when its group runs alone.

**Consequence.** The merge step runs `make test-invariants` once on a quiet machine.
