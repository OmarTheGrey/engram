---
date: 2026-12-01
author: claude-agent
type: change
card: TMPLEAK
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - scripts/clean-temp.ts
  - scripts/test/clean-temp.test.ts
  - Makefile
  - ENGRAM_OFFLINE=1 pnpm exec vitest run --project scripts scripts/test/clean-temp.test.ts
supersedes: none
---

**What.** `make clean-temp` (scripts/clean-temp.ts) deletes folders in the OS temporary folder named `engram-rn1-`, `engram-b4-`, `engram-d3-` or `engram-s05-` that hold nothing but pi's empty stores and were not modified within the last hour; it refuses, lists and keeps any other such folder and exits 1; `DRY=1` reports only.

**Why.** About 104,000 such folders sat in the lead's temporary folder on 2026-12-01, left before the fix.

**Result.** The test passes 8 of 8 on a fake temporary root: removal per prefix, other prefixes untouched, a keyed `auth.json`, `control.txt`, a nested folder, a non-JSON store and a plain file each refused and kept, recent folders kept, dry run, exit codes. Mutations: an `emptyStore` that accepts anything fails the refusal test; dropping the age check fails the recent test. The card did not run it against the real temporary folder.

**Consequence.** The lead runs `make clean-temp DRY=1`, then `make clean-temp`.
