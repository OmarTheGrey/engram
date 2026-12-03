---
date: 2026-12-03
author: claude-agent
type: decision
card: CDEL
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/adapters/src/fs-safe.ts
  - packages/adapters/src/files/index.ts
  - packages/adapters/src/letta/index.ts
  - packages/adapters/test/files/conditional-delete.test.ts
  - packages/adapters/test/letta/conditional-delete.test.ts
supersedes: docs/log/2026-12-03-cdel-decision-rename-aside.md
---

**What.** The rename aside keeps its design, with four corrections from the review (CDEL-2, 5, 6, 7).

**Why.** A recreated file was answered "deleted" (Letta also committed a delete over it); recovery put back judged tombstones and ran once per instance; the fallback put-back could overwrite a newer file on Windows.

**Result.** A file at the path after the removal is answered "changed"; Letta checks before committing and, if git took a file recreated during its commit, commits the index line back. A judged tombstone is renamed `.engram-gone` before removal and recovery deletes it; recovery runs on every locked call; the fallback is an exclusive copy. Mutations killed: no presence check, `aside` dropped, no post-commit check, gone restored, recovery once, rename fallback.

**Consequence.** Remaining: the in-place writer; a Letta stop between gone and commit leaves HEAD's version.
