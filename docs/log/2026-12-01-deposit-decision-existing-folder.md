---
date: 2026-12-01
author: claude-agent
type: decision
card: DEPOSIT
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/scripts/fetch_cassettes.py
  - "uv run pytest research/tests/test_fetch_cassettes.py -k folder"
supersedes: none
---

**What.** A fetch leaves a present folder that matches the record as it is (without reading or downloading the archive), fills an empty one, and refuses a non-empty one that differs, touching nothing.

**Why.** The card asks only that a complete folder be left alone. A differing folder may hold a live run's own cassettes, which a fetch must never overwrite; an empty one is what a live run that died before its first call leaves (`packages/runner/src/live.ts`), and the runner treats it as nothing recorded. Files are unpacked into a staging folder beside the target and renamed into place only when every one has been checked twice.

**Result.** Tests cover all three cases; a refused fetch leaves no `.engram/runs` folder at all.

**Consequence.** A reader who wants a fresh copy removes the folder by hand; the refusal names the first difference.
