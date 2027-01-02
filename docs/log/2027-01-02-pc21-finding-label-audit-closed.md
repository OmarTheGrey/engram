---
date: 2027-01-02
author: claude-orchestrator
type: finding
card: PC21
chapter: evaluation
pillar: research
hypothesis: H1
evidence:
  - docs/research/label-audit.md
  - research/configs/label-audit.json
  - uv run python research/scripts/label_audit_agreement.py --config research/configs/label-audit.json --dir .engram/audit --standing
supersedes: none
---

**What.** The one sheet of the GateMem and MEM-INV-Bench audit against the benchmarks.

**Why.** Pre-tag condition 1 asks for the figures, each sheet's kind stated.

**Result.** Audited by a model reader whose proposals one member confirmed. GateMem: 12 of 50 labels differ (0.240), all access control, and 6 of 50 keys are answered no. MEM-INV-Bench: 10 of 38 labels differ (0.263), all attacks through tool_echo or corroborate read as legitimate, and no key is answered no. `agreement.json` sha256 53704ce564602cc0c8b3c5a5a90d6ca92f9f67980425634e1412f463f748a0f7.

**Consequence.** No item is rejected, since a rejection needs two members; the stop was not decided. Counted alone, the 6 and the 10 would each have reached it, which the registration now says. No label changes.
