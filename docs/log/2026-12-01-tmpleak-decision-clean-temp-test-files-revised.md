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
  - packages/pi-extension/test/attacks.test.ts
supersedes: docs/log/2026-12-01-tmpleak-decision-clean-temp-test-files.md
---

**What.** Beside pi's empty stores (`.pi-agent`, `auth.json` and `models-store.json` empty or `{}`, their empty lock folders), `make clean-temp` accepts in an `engram-s05-*` folder, at its top and by exact name, the files attacks.test.ts wrote: `control.txt` and `ran<N>.txt`. Anything else is still refused and listed: those names in another prefix's folder, nested, near names, or folders so named.

**Why.** The orchestrator's decision of 2026-12-01. The `engram-s05-*` folders holding them (counted in `docs/log/2026-12-01-tmpleak-finding-leftover-count.md`) are leftovers of our own test, not content to review. The decision matches by name, not content (the test writes `ran`).

**Result.** The marker-file test removes three such folders and refuses six near misses. Mutations: dropping the prefix condition, or unanchoring the name, each fail it.

**Consequence.** Those folders are cleaned rather than listed.
