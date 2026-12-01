---
date: 2026-12-01
author: claude-agent
type: decision
card: X22
chapter: design
pillar: research
hypothesis: none
evidence:
  - packages/runner/src/spend-cap.ts
  - packages/runner/scripts/run.ts
  - packages/runner/test/spend-cap.test.ts
supersedes: docs/log/2026-12-01-x22-decision-shared-spend-root.md
---

**What.** The spend root defaults to `<home>/.engram/spend` (the user's home from `os.homedir()`), made on first use by a live run; `ENGRAM_SPEND_ROOT` overrides it, absolute and existing. Every live session run records each paid call there in billed dollars; a capped run sums every ledger there before each session. The cap comes from a config's `spend_cap_usd` (card PC3 puts 250 in each pilot config) or `ENGRAM_SPEND_CAP_USD`, the lower when both. A relative, missing named, or unwritable root exits 2.

**Why.** The lead asked that the operator's step (create the root, set two variables in every shell) be automated. The home folder is outside every checkout, so all worktrees of a machine share it.

**Result.** Tests point HOME and USERPROFILE, or the root, at a temporary folder; none writes to the real home.

**Consequence.** The operator sets nothing on one machine; another machine's spend counts once its folder is copied in.
