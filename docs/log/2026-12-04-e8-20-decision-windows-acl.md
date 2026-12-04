---
date: 2026-12-04
author: claude-agent
type: decision
card: E8.20
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/tools/context.ts
  - packages/cli/test/tools.test.ts
supersedes: none
---

**What.** On Windows a secret's folder (`secrets/`, `<home>/.engram-keys`) gets an access list of its owner alone, inherited by each file made in it: `icacls <folder> /inheritance:r /grant:r <domain>\<user>:(OI)(CI)F`, run before any secret is written; when icacls fails, the write is refused naming why.

**Why.** The review asked for an owner-only list or a stated refusal. Setting it on the folder, before the file exists, means no key is ever readable by another account even briefly, and covers the operator key, which core writes.

**Result.** A test reads the folder's and the file's lists and finds no other account (no SYSTEM, Administrators, Users, Everyone); a mutant without icacls fails. POSIX keeps 0700 and 0600.

**Consequence.** An administrator can still take ownership; that is the operating system's, not ours.
