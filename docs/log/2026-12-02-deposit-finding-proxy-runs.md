---
date: 2026-12-02
author: claude-agent
type: finding
card: DEPOSIT
chapter: limitations
pillar: research
hypothesis: H5
evidence:
  - docs/conventions/deposit.md
  - packages/bench/scripts/run-tau2.ts
supersedes: none
---

**What.** The fetch script cannot place H5's tau2 cassettes: a run whose calls go through the cassette proxy records outside `.engram/runs/<name>-live/...`, the only path the script computes.

**Why.** Card PC9 deposits H5's cassettes "as ADR 0036 has it", but tau2's live calls are served by the proxy (`packages/bench/scripts/run-tau2.ts`, wired for live models by card X11), not by the runner's live path (card DEPOSIT's review, finding DEPOSIT-15).

**Result.** `docs/conventions/deposit.md` names the gap: a proxy-recorded run needs its own target rule, in the script and the procedure, before card PC9's deposit.

**Consequence.** Card X11 or PC9 adds that rule; until then an H5 deposit is refused rather than placed where no replay reads it.
