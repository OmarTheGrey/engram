---
date: 2026-12-01
author: claude-agent
type: finding
card: PC3
chapter: design
pillar: research
hypothesis: H5
evidence:
  - docs/tasks/H5P.md
  - docs/research/preregistration.md
supersedes: none
---

**What.** Card H5P's drafted values name gpt-4.1 as H5's user simulator (row 14) and ask for its ratio (row 22); the lead replaced it with `openai/gpt-6.1-terra` on 2026-12-01.

**Why.** Found when pricing H5 with the new simulator: the draft's subsection in the pre-registration's proposed amendments and `docs/tasks/H5P.md` still say gpt-4.1.

**Result.** The design prices terra; nothing in the drafted text was edited here, since it is pre-registration text.

**Consequence.** Card PC1 must change H5P's simulator text (rows 14 and 22, and the cost bounds of row 15) when it restates the pre-registration. Also noted: pi-ai 1.3.0's catalogue does price gpt-4.1 (2 and 8 dollars per million), which row 22 said it did not.
