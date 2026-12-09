---
date: 2026-12-09
author: claude-orchestrator
type: change
card: TW47
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/mcp/test/agent.test.ts
  - packages/mcp/skill/engram/references/loops.md
  - packages/ingest/src/redact.ts
  - packages/ingest/test/mail.test.ts
  - packages/core/src/policy/fold.ts
  - packages/core/src/policy/identifiers.ts
  - packages/core/src/policy/cedar.ts
  - packages/core/test/unit/policy/identifiers.test.ts
supersedes: none
---

**What.** The review's findings on card TW47, closed: the packs reached no MCP surface test (now `memory_policy_test` denies a validating CPF and passes one off by a digit, `memory_policy_diff` names the dropped pack, and the skill shows both); TW22's redactor never read the packs (now it reads every one); separators such as a no-break space were not held (every pack row now reads core's fold, moved from the redactor to `policy/fold.ts`); Cedar refused a pack beside `pii` off (now exported).

**Why.** The MCP is the main surface, and a redactor that misses a third party's Aadhaar leaks it.

**Result.** 60 tests in `identifiers.test.ts`, two in `mail.test.ts`, one in `agent.test.ts`. Pilot-run code edited: `policy/secrets.ts` (`scan` folds for a rule that asks). Registered bytes: no rule that predates the packs sets `fold`; `make redteam` keeps `h1-redteam.json`'s MANIFEST sha256.

**Consequence.** Merged with post-dogfood; NOTICE holds one Doppelganger section.
