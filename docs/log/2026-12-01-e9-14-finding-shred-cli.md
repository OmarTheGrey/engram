---
date: 2026-12-01
author: claude-agent
type: finding
card: E9.14
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - docs/log/2026-12-01-e9-13-finding-surfaces.md
  - packages/cli/test/erase.test.ts
supersedes: none
---

**What.** Through the CLI a receipt is redaction-only today: no surface supplies a key provider, so `engram erase` under a shred policy fails at the plane with its reason.

**Why.** Card E9.13's finding; an operator key provider is being built separately.

**Result.** The shred paths (key tombstones, the wrapped-key search, the per-store sealed line) are tested in core with the test provider.

**Consequence.** Once a provider is wired into the opener, `engram erase` uses it with no change here.
