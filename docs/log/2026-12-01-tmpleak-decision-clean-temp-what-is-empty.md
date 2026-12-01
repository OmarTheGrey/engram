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

**What.** `make clean-temp` counts as pi's empty stores: the `.pi-agent` folder, `auth.json` and `models-store.json` each an empty file or a JSON object with no key, the lock folders `auth.json.lock` and `models-store.json.lock` when empty, or nothing at all. A link is never followed and refuses its folder.

**Why.** These are what the leftovers hold: on the lead's machine 103,890 `.pi-agent/auth.json`, 103,686 `models-store.json`, 1,444 and 2 lock folders, the stores `{}` (a read-only count with `find` on 2026-12-01). A non-empty `auth.json` could hold a key and must be looked at, not deleted.

**Result.** The refusal test plants a keyed `auth.json` and a non-JSON one; both are refused and kept.

**Consequence.** Folders holding test files are refused and listed (the finding on them).
