---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW21
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/ingest/src/sources.ts
  - packages/cli/src/secret-places.ts
  - docs/decisions/0014-no-bypass.md
supersedes: none
---

**What.** The review fix pass of card TW21 made a forged transcript catchable, not impossible.

**Why.** An agent can write a session file the person's own stage would read as theirs.

**Result.** A session file outside Claude Code's, Codex's or pi's own folders needs `--allow-outside`; a Claude Code transcript must be named for its session; each source's path, size and modified time are printed and cached, its file's name is in each locator, and `--dry-run` shows every prompt first. An agent with file tools can still write a well-formed file inside a harness's own folder: the hook guards Engram's own places, not the harnesses'. The person's review before acceptance is the last check.

**Consequence.** Stated in the package README.
