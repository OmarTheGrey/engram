---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: PC12
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/configs/interim/interim-h2-medium.json
  - packages/runner/src/interim.ts
supersedes: none
---
**What.** H2's interim judge kept LongMemEval's limit of 10 output tokens though its free endpoint can reason, so a verdict could come back empty, and the go or no-go hold did not check that verdicts parsed.

**Why.** The interim copies kept every registered field but the model's.

**Result.** pi-ai sends each free judge reasoning off (tested on the catalogue), each interim judge has at least 1,024 output tokens, and the hold fails for good, exit 8, below nine parsed of ten.

**Consequence.** The interim judge's limit is a field an interim copy may change.
