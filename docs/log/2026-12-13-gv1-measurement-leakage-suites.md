---
date: 2026-12-13
author: claude-orchestrator
type: measurement
card: GV1
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - research/results/h1-leakage.json
  - research/configs/leakage.json
  - packages/server/test/leakage.test.ts
  - packages/mcp/test/leakage.test.ts
  - packages/cli/test/parity.test.ts
  - packages/pi-extension/test/parity.test.ts
  - "uv run python research/scripts/leakage.py --config research/configs/leakage.json --out research/results/h1-leakage.json"
supersedes: docs/log/2026-12-13-gv1-measurement-leakage.md
---

**What.** The leakage row as card GV1 left it, restated with the suites that feed it. The earlier entry named `packages/mcp/test/leakage-agent-profile.test.ts` as evidence for a number it does not feed.

**Why.** The fix pass's finding 5.

**Result.** The row's 9,698 probes (0 leaks) come from the four suites `research/configs/leakage.json` names: the HTTP API's (`packages/server/test/leakage.test.ts`, 4,438, the guard's probes among them), MCP's condition C7 suite (`packages/mcp/test/leakage.test.ts`, 552, unchanged, since C7's four tools do not include `memory_guard`), the CLI's with the TUI (`packages/cli/test/parity.test.ts`, 2,328 and 2,332) and pi's (48). The guard's MCP probes run in the agent-profile suite, outside the row, as card TW17 decided for that suite. The fix pass changed no probe; its rerun gave the same bytes, sha256 0c1fb9897bc88bc65291c7b49f62963ed3ddce6e8f5db8410d68b980a724bd7b.

**Consequence.** None.
