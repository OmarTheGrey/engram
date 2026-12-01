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
supersedes: docs/log/2026-12-01-tmpleak-decision-clean-temp-refusals.md
---

**What.** A refused folder, or one that could not be read or removed, does not stop `make clean-temp` from removing the clean folders beside it. It removes those, and keeps and lists every other folder with its reason or error code.

**Why.** The task says refuse and list. Refusing the whole run over one odd folder among over a hundred thousand (`docs/log/2026-12-01-tmpleak-finding-leftover-count.md`) would leave the cleanup undone until each is handled by hand, and removing a folder holding only empty stores loses nothing. The exit code (1, or 3 for an error) still tells the operator to look.

**Result.** The refusal test removes the clean folder and keeps six refused ones; the EPERM and failed-removal tests remove the folders after the one kept.

**Consequence.** The lead reviews the listed folders by hand.
