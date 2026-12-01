---
date: 2026-12-01
author: claude-agent
type: change
card: TMPLEAK
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - scripts/clean-temp.ts
  - scripts/test/clean-temp.test.ts
  - Makefile
  - ENGRAM_OFFLINE=1 pnpm exec vitest run --project scripts scripts/test/clean-temp.test.ts
supersedes: docs/log/2026-12-01-tmpleak-change-clean-temp.md
---

**What.** `make clean-temp` as it stands: folders named `engram-rn1-`, `-b4-`, `-d3-`, `-b5-` or `-s05-`, untouched for an hour, holding only pi's empty stores (and attacks.test.ts's marker files in `-s05-` ones), are deleted. Others are refused and listed (exit 1). A folder it cannot read or remove is kept and listed with its error code (exit 3). One removed meanwhile is counted as gone. Links are never followed.

**Why.** The card, the orchestrator's two decisions and review findings TMPLEAK-1 and 2.

**Result.** 15 tests on a fake root pass: removal, refusals, marker files, age, dry run, an injected EPERM, a real `icacls` deny (Windows), a racing deleter, a failed removal, exit codes, links. Eight mutations each fail a test, among them `statSync` in `walk` and no per-folder catch.

**Consequence.** The lead runs `make clean-temp DRY=1`, then `make clean-temp`.
