---
date: 2027-01-02
author: claude-orchestrator
type: failure
card: GV54
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/tools/local.ts
  - packages/cli/test/tools.test.ts
supersedes: none
---

**What.** On Windows a refused rollup or seal by an agent's tool removed every empty folder above the one it made, up to the first that held something.

**Why.** It walked up from its folder until it met the first one Node said it had made. Node names that one with a long-path prefix there, so the two never matched. It was listed as a low risk of another spelling.

**Result.** The tool makes each missing folder itself and takes back those it made. Tested under another letter case, by a link, and with empty folders above.

**Consequence.** Only folders under `cuts/` could go, and only empty ones, so no file was lost.
