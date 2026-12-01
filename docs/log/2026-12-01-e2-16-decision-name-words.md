---
date: 2026-12-01
author: claude-agent
type: decision
card: E2.16
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/policy/secrets.ts
  - packages/core/test/unit/plane/bypass.test.ts
  - packages/core/test/unit/distill/scrub.test.ts
supersedes: none
---

**What.** A word of a name is cut at `_`, a digit, a lower-to-upper change and an acronym's end (`APIKey`), and case marks it, so the rule is matched without the `i` flag. Words: KEY, TOKEN, SECRET, PASSWORD, PASSWD, PWD, AUTH, CREDENTIAL and the plurals KEYS, SECRETS, PASSWORDS, CREDENTIALS; TOKENS is not one. A word ending in TOKEN, SECRET, PASSWORD or PASSWD counts (`AUTHTOKEN`, `PGPASSWORD`), as does KEY after api, access, secret, private, signing or auth in one word (`APIKEY`).

**Why.** Any word, not the last only, keeps `SECRET_KEY_BASE`. The suffixes keep real compound names. TOKENS names a count here (`max_tokens`, `prompt_tokens`); a list of keys or secrets is still secret.

**Result.** D1's scrub test of a whole array value now uses `keys`; `tokens: [...]` is no longer taken whole by the scrub. The content guard still judges every recorder write.

**Consequence.** If wrong, a bypass reason keeps a value under a count-like name; the attempt's other rules (`sk-`, 32-character runs, URL credentials) still apply.
