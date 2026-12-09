---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW62
chapter: evaluation
pillar: twin
hypothesis: none
evidence:
  - research/results/MANIFEST.md
  - research/scripts/reproduce.py
supersedes: none
---

**What.** Registered bytes after card TW62, on the branch rebased onto 05a54976.

**Why.** The brief asks the proof that no registered result moved.

**Result.** Each rerun by its script and equal to its MANIFEST sha256: h1-gate-mutation-audit (35 of 37 mutants killed, as committed), h1-quint-trace-replay, h1-audit-report, h1-consent-gate, h3-erasure-residue, h3-erasure-residue-shred, h1-policy-cases, h3-erasure-receipt, h1-drift-fixture, h5-procedure-scan, h1-injection-screen, h1-secret-guard. h2-cedar-properties was skipped (cvc5 not installed); the Cedar export's change refuses only a policy naming `confirmation.delegated`, which no preset does, and the unit test pins every preset's export. The first audit attempt exited 1 because the tree held an uncommitted test file, and the first shred run was stopped by its time limit under load; both passed rerun alone. Registered presets, configs, fixtures and cassettes are untouched.

**Consequence.** Only `h1-leakage` moved, as the card names. After the rebase onto 1f00fa9e, h1-policy-cases, h1-consent-gate, h1-secret-guard, h1-injection-screen, h1-audit-report, h1-drift-fixture, h5-procedure-scan, h1-quint-trace-replay and h3-erasure-receipt were rerun again, each equal.
