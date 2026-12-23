---
date: 2026-12-23
author: claude-orchestrator
type: change
card: GV5
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/text-index.ts
  - packages/core/src/plane/read.ts
  - packages/core/src/plane/read-reason.ts
  - packages/core/src/log/projection-verify.ts
  - packages/mcp/src/agent/tools.ts
  - packages/cli/src/doctor.ts
supersedes: none
---

**What.** The review's fixes. An item whose content may be stored sealed (a person scope on a handle with a key provider) is explained by `term#<n>`, the place of each matched question word, never the word; memory_guard reads the places back from the asker's question. The tokeniser folds case after NFKD. The fetch offers active items first, then most words, then the latest valid_from, and a guard it cut ends its reason `; fetch cut at <m>`. `engram log verify --projection` now compares `item_text_rows` and every posting. memory_guard's answer names the words matched, doctor's warning the verify command, the skill the cut; residue.ts's stale tsvector comment is fixed.

**Why.** The review's blocking defects and smaller points.

**Result.** Text index 25 tests, projection verify 28, read reason property and guard plans pass on both backends.

**Consequence.** Pilot-run code edited: none. Registered bytes: no MANIFEST row reads these paths.
