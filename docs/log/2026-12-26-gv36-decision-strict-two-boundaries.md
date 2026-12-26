---
date: 2026-12-26
author: claude-orchestrator
type: decision
card: GV36
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/gateway/src/strict.ts
  - packages/gateway/test/strict.test.ts
  - docs/decisions/XXXX-the-gateway.md
supersedes: none
---

**What.** `strict` draws two kinds of boundary: possible ones, drawn wide, between which every piece must cite; and clear ones, the only places the text is parted.

**Why.** No list of short forms is ever complete, and each wrong guess either showed an uncited sentence or half of a cited one.

**Result.** A clear end is a stop right after a released citation, or a stop and an empty line. A part is shown whole, in the model's own characters, or left out. The filter reads one character at a time, so cuts cannot matter. Over 120,000 replies built of labelled sentences, run once, nothing uncited, partial or altered was shown.

**Consequence.** It costs cited sentences: beside an uncited one, after a heading or in a table they are often left out. Of 24 ordinary replies written here, 14 pass whole. The README says so.
