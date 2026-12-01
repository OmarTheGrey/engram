---
date: 2026-12-01
author: claude-agent
type: measurement
card: E2.16
chapter: results
pillar: research
hypothesis: none
evidence:
  - research/results/h1-secret-guard.json
  - research/configs/secret-guard.json
  - research/results/MANIFEST.md
  - "uv run python research/scripts/secret_guard.py --config research/configs/secret-guard.json --out research/results/h1-secret-guard.json"
supersedes: docs/log/2026-11-21-e2-9-measurement-h1-secret-guard-v.md
---

**What.** The unregistered row `research/results/h1-secret-guard.json` moved, as card E2.16 names: sha256 3a07bb48..., commit 74de758f.

**Why.** The guards now scan `provenance.ref`, so the result gains a ref route (each synthetic and identifier text written as a ref, judged by the gate's stage, both guards in block) and its limits drop "provenance.ref is not scanned".

**Result.** Every earlier key is byte for byte as it was but `limits`. Ref route: 1,200 of 1,200 synthetic texts at the expected outcome (BLOCK denied, REVIEW held), by construction as before; identifiers 0 of 900 denied or held. Two runs gave the same sha256.

**Consequence.** A proof that the ref is read at the gate, on synthetic data; never a hypothesis result.
