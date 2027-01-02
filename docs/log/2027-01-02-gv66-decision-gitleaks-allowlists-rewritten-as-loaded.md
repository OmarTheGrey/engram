---
date: 2027-01-02
author: claude-orchestrator
type: decision
card: GV66
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/policy/secrets.ts
  - packages/core/test/unit/policy/secrets-growth.test.ts
  - packages/core/src/vendor/gitleaks-rules.ts
supersedes: none
---

**What.** Four of gitleaks' allowlist patterns are replaced as the guard loads, and the vendored table stays as generated.

**Why.** They are linear in gitleaks' engine and not in this one. Editing the table by hand would be lost at the next `make gitleaks-rules`, and that run admits rules by timings, which a busy machine can change.

**Result.** A list of pairs, the vendored text and the same with one way to match. Each pair is held equal on 40,000 generated texts, and a pair whose vendored side is gone fails its test.

**Consequence.** A new pin of gitleaks that changes one of the four is noticed, and a new pattern past the line is named by the card's check.
