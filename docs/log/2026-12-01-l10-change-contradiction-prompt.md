---
date: 2026-12-01
author: claude-agent
type: change
card: L10
chapter: implementation
pillar: plane
hypothesis: H3
evidence:
  - packages/core/src/lint/model.ts
  - packages/core/test/unit/lint/model.test.ts
  - "make test-one T=packages/core/test/unit/lint/model.test.ts"
supersedes: none
---

**What.** `LINT_PROMPTS.contradiction` gains one line after its contradiction rule: different values for the same attribute of the same subject are a contradiction even when one reads as a later update, since both are still stored as true.

**Why.** Lead-decisions item 44, answer (a), and the pre-registration's H3 metric, which already states the rule.

**Result.** The prompt grows from 619 to 835 characters (sha256 `b25a3f79...`); the unsupported-claim prompt (sha256 `963578df...`, pinned by a new test), the settings, the schemas and the input shape are unchanged. `model.test.ts`: 43 passed. Mutation check: the line moved after the "consistent" rule fails the new test, then restored.

**Consequence.** Every contradiction request's cache key changes, so the lint cassettes are recorded again in this PR.
