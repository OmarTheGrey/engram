---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW21
chapter: related-work
pillar: twin
hypothesis: none
evidence:
  - docs/absorbed.md
  - packages/ingest/src/jsonl.ts
  - packages/ingest/src/reader.ts
  - packages/ingest/src/zip.ts
supersedes: none
---

**What.** Card TW21 read how Khoj, WeClone, screenpipe, claude-code-log, ccusage, convoviz and chatgpt-exporter read these formats, at pinned commits, and took what makes the readers sturdier.

**Why.** The lead lifted the licence limit; vendor formats change without notice.

**Result.** Taken: a torn last line skipped, CRLF and a byte order mark tolerated (claude-code-log, ported), detection by shape (convoviz, ported), Codex's marker matching (ported), lone surrogates made U+FFFD, NUL dropped (Khoj, idea), a shortest-prompt floor (WeClone, idea), ZIP members checked by CRC-32. Not taken: WeClone's dropping of messages holding personal data (the gate's guards decide), Khoj's removal of long words and claude-code-log's rendering of unknown blocks as text (each alters or invents the person's text), screenpipe's near-duplicate test (core's normalised hash suffices). No copyleft code: Khoj and WeClone (AGPL-3.0) and screenpipe (its own licence) gave ideas only.

**Consequence.** Four rows in `docs/absorbed.md`; no notice, since nothing was copied.
