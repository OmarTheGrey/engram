---
date: 2026-12-02
author: claude-agent
type: failure
card: DEPOSIT
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/tests/test_fetch_cassettes.py
  - research/scripts/fetch_cassettes.py
supersedes: none
---

**What.** Two new tests of the fix pass failed on their first run.

**Why.** The disk-error test found that a failed unpack left `.engram/runs` behind: the cleanup removed the empty parent folders before the staging folder inside them, so none was empty. The licence test compared PINS.md's MEM-INV-Bench cell, "MIT (code, `LICENSE`, ...)", with a shortened form it does not contain.

**Result.** The staging folder is now removed before the parents; the licence test compares each benchmark's licence identifier with the start of its PINS.md cell, and GateMem's dataset licence in full. Both pass, with the 117 other tests.

**Consequence.** Nothing beyond this card.
