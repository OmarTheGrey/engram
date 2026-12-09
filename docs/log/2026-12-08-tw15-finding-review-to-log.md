---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW15
chapter: related-work
pillar: twin
hypothesis: none
evidence:
  - packages/tag/src/twin.ts
  - research/configs/crosswalk.json
  - docs/absorbed.md
supersedes: none
---

**What.** What the review asked to log. (a) Rendered prose is plain text: only tag openers are defused, nothing is HTML-escaped, so cards TW17 and TW43 escape it when they render HTML. (b) A label mid-body (a model echoing one) survives, marked as inference; only a leading label is removed. (c) On a refusal turned from an uncited answer, `explain` on its read id shows the read returned items, unlike the other five reasons. (d) The reviewer reran the crosswalk with `--legal`: all 37 quotes stood, bytes unchanged; both licences were reread at their commits with `gh api`.

**Why.** Each bears on a later card or confirms this one.

**Result.** (c) is a residue of ADR 0068: card TW17 should answer from a read whose items it then cites, or record the refusal.

**Consequence.** Cards TW17 and TW43 inherit (a) to (c).
