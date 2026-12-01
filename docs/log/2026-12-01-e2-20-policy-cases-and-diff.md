---
date: 2026-12-01
author: claude-agent
type: change
card: E2.20
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/policy/cases.ts
  - packages/core/src/policy/diff.ts
  - packages/core/test/unit/policy/cases.test.ts
  - packages/core/test/property/ceiling.test.ts
  - "make test-one T=packages/core/test/unit/policy/cases.test.ts"
supersedes: none
---

**What.** Core gained a policy case runner (`parseCaseSuite`, `runCaseSuite`) and a structural diff with a ceiling check (`structuralChanges`, `ceilingWidenings`, `policyDiff`), with starter suites for strict, medium and permissive in packages/core/policies/tests/ and for twin and knowledge in packages/pi-package/profiles/tests/.

**Why.** Card E2.20: a policy author tests a policy in YAML, without TypeScript, and a reviewer sees what a candidate policy changes and whether it opens anything a ceiling forbids. Rule 1 keeps both in core.

**Result.** The acceptance file passes, 48 tests: five starter suites (109 cases) pass under their own policies, and each ceiling dimension is flagged by its own case. The ceiling property passes, 31 tests. Mutants killed: a rule mismatch ignored, the confidence floor, may_read, ttl, review, injection screen and unattested-floor widenings each removed.

**Consequence.** The server, the CLI and the TUI call these; nothing registered changes.
