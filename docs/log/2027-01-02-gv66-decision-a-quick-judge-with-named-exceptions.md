---
date: 2027-01-02
author: claude-orchestrator
type: decision
card: GV66
chapter: design
pillar: govern
hypothesis: none
evidence:
  - scripts/pattern-steps.ts
  - scripts/test/patterns.test.ts
supersedes: none
---

**What.** A test judges every pattern that someone else's text reaches against the line, and names a new one past it.

**Why.** The whole survey takes many minutes, so nobody runs it for a change. A ledger of judged patterns was the other choice; it would conflict in every branch.

**Result.** A quick judge reads a pattern on runs placed before each of its choices, in counted steps, and cuts a bounded repeat short, which adds steps but no growth. It finds every pattern of these packages the whole survey found, and judges some 860 in seconds. Eleven stay as exceptions, each with its reason, and a test fails on one that is gone or no longer grows.

**Consequence.** It is a search, so a pattern it does not name is not proved linear. gitleaks' rules keep their own admission.
