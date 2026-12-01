---
date: 2026-12-01
author: claude-agent
type: finding
card: ADRC
chapter: limitations
pillar: research
hypothesis: H4
evidence:
  - docs/tasks/poc-plan.md
  - docs/research/preregistration.md
  - docs/research/claims.md
supersedes: none
---

**What.** Two documents call store independence model-free or proven.

**Why.** `docs/tasks/poc-plan.md` calls card X23's check "model-free"; the pre-registration's H4 says "proven by a request-identity check" and "a proven property of the design". ADR 0035 and the claims ledger say shown on scripted models.

**Result.** `make lint-docs` does not scan the pre-registration.

**Consequence.** A follow-up of card PC4 before the tag (backlog, card ADRC section).
