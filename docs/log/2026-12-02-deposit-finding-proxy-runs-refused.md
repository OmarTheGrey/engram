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
  - "uv run pytest research/tests/test_fetch_cassettes.py -k proxy_recorded"
supersedes: docs/log/2026-12-02-deposit-finding-proxy-runs.md
---

**What.** The fetch script cannot place cassettes a run records through the cassette proxy (H5's tau2, and MERIT's), which land outside `.engram/runs/<name>-live/...`, the only path it computes.

**Why.** Card PC9 deposits H5's cassettes "as ADR 0036 has it", but tau2's and MERIT's model calls are served by the proxy (`packages/model/src/proxy.ts`), not by the runner's live path. The earlier entry said an H5 deposit "is refused"; it was refused only because no folder lay at the computed path (verification finding V-4).

**Result.** `pack` and `fetch` now refuse a config whose benchmark is `tau2` or `merit` by rule (`PROXY_BENCHMARKS`), naming the cassette proxy and cards X11 and PC9; two tests hold it. `docs/conventions/deposit.md` names the gap.

**Consequence.** Card X11 or PC9 adds a target rule for proxy-recorded runs and removes the refusal.
