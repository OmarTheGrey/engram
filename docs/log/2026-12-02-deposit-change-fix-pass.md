---
date: 2026-12-02
author: claude-agent
type: change
card: DEPOSIT
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/scripts/fetch_cassettes.py
  - research/tests/test_fetch_cassettes.py
  - docs/conventions/deposit.md
  - "uv run pytest research/tests/test_fetch_cassettes.py"
supersedes: none
---

**What.** Card DEPOSIT's fix pass after its review: the three important findings and the small minors.

**Why.** The review found a cited commit a squash merge drops, a path test partly typed by hand, names a Windows disk merges, and smaller gaps.

**Result.** Before: 72 tests. After: 119, all offline. Records now carry the archive's `size`, which stops a download that runs past it. The floor also refuses keys in any case, Bearer tokens, encoded or split environment keys, `token`, `password` and `x-goog-api-key` fields, `~/.engram/` and a WSL home path; `person:omari` no longer trips it. The procedure says what to do on any refusal, fetches the sandbox trial back with `DEPOSITS=`, and names the proxy-run gap. New tests kill the surviving mutants (gzip time, suite, cassette name, pack's two checks, size bound, Bearer, WSL), each failing one to three tests.

**Consequence.** Ready for card PC5.
