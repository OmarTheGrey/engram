---
date: 2026-12-02
author: claude-agent
type: finding
card: TUI-W
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - docs/design/screens/doctor.ansi
  - make tui-screens
supersedes: none
---

**What.** `make tui-screens` is not byte-stable for the doctor screenshot: its digest key line names a key id drawn afresh on each run (`key 7e9189f7` committed, `key 0e1b1826` on the fix pass's rerun).

**Why.** Found when the fix pass reran the target to check whether the focus change moved a screenshot; it moved nothing else.

**Result.** The doctor files were left as committed. `screens.test.ts` checks only home, read and write deny byte for byte, so no test catches it.

**Consequence.** A later pass seeds the digest key in the screenshot workspace, or masks the id, before doctor joins the checked screens.
