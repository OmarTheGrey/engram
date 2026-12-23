---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV50
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/test/mcp-cli-tools.test.ts
  - scripts/test/core-determinism-rule.test.ts
  - packages/core/test/unit/plane/guard-plans.test.ts
  - packages/core/test/bench/guard-harness.test.ts
  - packages/core/test/unit/policy/secrets.test.ts
  - packages/runner/test/durable.test.ts
supersedes: none
---

**What.** `make test` failed six tests. Two were this card's: the CLI tools test that erased over a server under the waiver now meets item 4's 403 (rewritten to expect the refusal), and the determinism rule pins `postgres.ts`'s `Date.now` lines, which item 8's import moved by one; the test's title is named by the crosswalk, a MANIFEST row, so a doc comment above them was rewrapped to keep them at 211 and 229. Four were load, each passing when its file ran alone: guard-plans on Postgres (ANALYZE cancelled after 30 seconds), the guard harness on Postgres, the secret rules' admission timing, and the durable runner's import walk, which met another suite's transient `.lint-probe` file.

**Why.** Another four agents share the machine.

**Result.** All six pass.

**Consequence.** None.
