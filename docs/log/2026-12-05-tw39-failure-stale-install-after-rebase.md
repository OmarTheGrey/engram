---
date: 2026-12-05
author: claude-orchestrator
type: failure
card: TW39
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/registry.ts
  - pnpm-lock.yaml
supersedes: none
---

**What.** After the first rebase, `make test` failed 87 test files with "Cannot find package '@engram/ingest'". The leak suite's row `h1-leakage` then failed with "the cli suite wrote no records".

**Why.** Card TW21 merged the new workspace package `packages/ingest` while this card was being built, and the worktree's `node_modules` predated it.

**Result.** `pnpm install --frozen-lockfile` fixed both. The row then regenerated to its recorded sha256, and `make test` failed only on the timeouts recorded beside this entry.

**Consequence.** After a rebase that brings in a package, install before any gate, as the brief now says.
