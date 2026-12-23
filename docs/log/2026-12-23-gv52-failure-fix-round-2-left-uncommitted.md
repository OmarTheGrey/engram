---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV52
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/read.ts
  - packages/core/src/log/cut.ts
  - packages/core/test/unit/plane/guard-candidates.test.ts
  - packages/core/test/unit/log/segment-label.test.ts
supersedes: none
---

**What.** Edits for the case-twin defect and the sealed-label strip (read.ts, guard.ts, cut.ts, two tests, the MCP tool and contract wording) sat in the worktree uncommitted and untested while the card-id rename was committed at 39c1887d3, which went to review without them.

**Why.** The rename step committed through the index only and left the edits for a later step, noting them in the resume file but not in PR.md.

**Result.** This fix round ran them: both new tests failed against the committed sources and pass with the edits, on SQLite and embedded Postgres. They are committed as tests first (ea8bbcbb6), then the fix.

**Consequence.** A step that leaves another's edits uncommitted names them in PR.md as well as the resume file.
