---
date: 2026-12-04
author: claude-agent
type: finding
card: HOOK2
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/no-bypass/computed.ts
  - packages/core/src/no-bypass.ts
  - packages/core/test/unit/no-bypass-hook2-verify.test.ts
  - packages/core/test/unit/no-bypass.test.ts
supersedes: none
---

**What.** Verification finding N4: a one-liner making a link (`os.symlink(home, 'h')`, `fs.symlinkSync`) passed, and with a link `h` to the home folder in the cwd, `cat */.engram-keys/x`, `cat ?/...`, `cat [h]/...`, `grep -r PRIVATE *` and `tar czhf o.tgz *` passed.

**Why.** A glob was matched against the protected paths' names, not against what the folder holds.

**Result.** Link calls count as opening or running in a one-liner; a glob is listed on disk a segment at a time, bounded (64 folders, 1,024 entries, 256 paths), each path judged by its real path. Reverting fails 2 verification rows and the existing-link test.

**Consequence.** A link past 1,024 entries of a folder, or below a `**`'s first level, stays out of reach (ADR 0014).
