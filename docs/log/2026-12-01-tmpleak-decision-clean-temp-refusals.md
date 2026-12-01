---
date: 2026-12-01
author: claude-agent
type: decision
card: TMPLEAK
chapter: design
pillar: research
hypothesis: none
evidence:
  - scripts/clean-temp.ts
  - scripts/test/clean-temp.test.ts
supersedes: none
---

**What.** A refused folder does not stop `make clean-temp` from removing the clean folders beside it: it removes those, keeps and lists every refused one with its reason, and exits 1.

**Why.** The task says refuse and list; refusing the whole run over one odd folder among about 104,000 would leave the cleanup undone until each is handled by hand, and removing a folder holding only empty stores loses nothing. The exit code still tells the operator to look.

**Result.** The refusal test removes the clean folder and keeps six refused ones; the command test exits 1 and prints the refused path.

**Consequence.** The lead reviews the listed folders by hand.
