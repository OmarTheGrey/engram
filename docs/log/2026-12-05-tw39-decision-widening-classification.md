---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW39
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/policy/diff.ts
  - packages/core/test/unit/policy/load-options.test.ts
supersedes: none
---

**What.** `POLICY_WIDENING` and `PROCEDURE_WIDENING` in `diff.ts` classify every key of the policy and of the procedure options, each with a reason: under a rule of `ceilingWidenings`, or never widening. Never widening are `id`, `version`, `schema_version` and `erasure`. Typed as `Record<keyof ...>`, the tables fail the type check when a key is added. A test holds their keys to the Zod shapes at run time. Decided by the orchestrating session under the lead's delegation of 2026-12-03.

**Why.** The review of 2026-12-05 asked for a structural test, so that a new or unclassified key fails rather than passes the ceiling unchecked.

**Result.** Four deliberate code breaks were each caught by one or two tests: a reach off by one, the redirect rule disabled, the threshold rule reversed, and a misnamed key.

**Consequence.** A schema card adds its key's classification in the same pull request.
