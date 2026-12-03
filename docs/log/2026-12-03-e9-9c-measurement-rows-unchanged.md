---
date: 2026-12-03
author: claude-agent
type: measurement
card: E9.9c
chapter: evaluation
pillar: twin
hypothesis: none
evidence:
  - research/results/MANIFEST.md
  - research/results/h1-gate-mutation-audit.json
  - research/configs/gate-mutation-audit.json
  - research/results/h1-consent-gate.json
  - research/configs/consent-gate.json
  - research/results/h1-policy-cases.json
  - research/configs/policy-cases.json
  - research/results/h1-leakage.json
  - research/configs/leakage.json
  - "uv run python research/scripts/<name>.py --config research/configs/<config>.json --out <scratch>"
supersedes: none
---

**What.** The rows a grant change or a promotion can reach rerun alone into a scratch folder, one at a time, after the grant gate and invariant 2 changed.

**Why.** Card X16's audit runs invariant 2 on mutated copies, and the consent, policy-case and leakage rows drive the plane's gates; a new run or rule could move a byte.

**Result.** h1-gate-mutation-audit 842da604...b50107, 32 of 34 mutants killed, survivors I1-status-ignored and I1H-store-delete-skipped, as before, about 5 minutes; h1-consent-gate 3b0a06f4...48ec14; h1-policy-cases 4421fd16...0abb7; h1-leakage 414af1db...064fa. Each equals its MANIFEST sha256. No row moves: no row's policy has content guards with a grant change after an owner's acceptance.

**Consequence.** Nothing to regenerate.
