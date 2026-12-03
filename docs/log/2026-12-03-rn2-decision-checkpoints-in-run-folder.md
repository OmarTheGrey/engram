---
date: 2026-12-03
author: claude-agent
type: decision
card: RN2
chapter: design
pillar: research
hypothesis: none
evidence:
  - docs/decisions/XXXX-durable-runner-tasks-and-record-of-truth.md
  - packages/runner/src/journal.ts
supersedes: none
---

**What.** The checkpoints are Pi Durable's SQLite storage at `<out>/durable/harness.sqlite`, inside the run's output folder under `.engram/runs/`, never under `~/.engram`.

**Why.** A checkpoint belongs to one run's folder as its results do; the JSONL storage keeps the whole history in memory, and memory storage persists nothing.

**Result.** `RunJournal` removes `durable/` whenever it starts a folder afresh or merges into it (`DURABLE_DIR` in `journal.ts`), so a default run over an old durable folder cannot leave checkpoints a later resume would trust; checkpoints whose fingerprint differs from the folder's `run.json` are refused before any session runs (`durable.test.ts`, "checkpoints of another run").

**Consequence.** ADR XXXX, decision 2.
