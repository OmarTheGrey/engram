---
date: 2026-12-01
author: claude-agent
type: change
card: X22
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/src/spend-cap.ts
  - packages/runner/src/live.ts
  - packages/runner/test/spend-cap.test.ts
  - research/tests/test_run_limits.py
supersedes: none
---

**What.** The fix pass after the verification of the review's fixes: a call recorded with no ratio is converted when read once its ratio exists (N1); with no cap the spend record is best effort (a root that cannot be made, read or written warns and the run goes on); the judge is billed at its own pin through `spendModels` (N2); tests for a catalogue that prices cache reads at 0 and for a pause at exactly the cap; and test_run_limits.py checks card PC2's sources (N5).

**Why.** The verifier's list for a3-x22 before merge.

**Result.** spend-cap.test.ts: 31 pass; test_run_limits.py: 48 pass, and 49 with PC2's gpt-6.1-terra entry, listing and custom-models.json copied in. Seven new mutations of these fixes are each caught.

**Consequence.** One stray live call can no longer block the machine's later runs.
