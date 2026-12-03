---
date: 2026-12-03
author: claude-agent
type: decision
card: E9.3
chapter: design
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/XXXX-knowledge-lineage-and-conflicts.md
  - packages/core/src/visible.ts
supersedes: none
---

**What.** The lineage panel shows an item only where the read filter returns it now, a version only as a visible event carries it, a supersession link only between ids the viewer is shown, and only the viewer's own reads.

**Why.** The card says never to reveal an item, read or reader the viewer cannot see; reusing visibleEvents and the item rule adds no disclosure rule, and a read event is shown to its maker alone (ADR 0009 D5, card RD2).

**Result.** A closed or held version leaves the panel and is named by id where its successor's lineage names it; another member's reads are neither named nor counted.

**Consequence.** Showing a closed version under a past `valid_at` is a backlog row. If wrong, the panel shows less history than a by-time read could, never more.
