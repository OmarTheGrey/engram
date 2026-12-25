---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: GV32b
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/governance.ts
  - packages/server/src/workspace.ts
  - packages/cli/src/registry.ts
  - packages/core/test/unit/plane/governance.test.ts
  - packages/server/test/governance.test.ts
supersedes: none
---

**What.** The card's Decision field. The auditor scope is `role:audit` (`DEFAULT_AUDIT_SCOPE`), which `engram serve`, `engram mcp` and `engram policy history` may rename with `--audit-scope`; its members see every change and the policy head, anyone else only its own membership changes. A governance event names the actor who started the process (its `--as`), else the process principal `process:engram`; never a key, a key's id, a file's path or a file's content.

**Why.** An operator grants a role by membership in the files the history records, so the auditor's own grant is itself recorded. A key or path in a reason would put a secret's handle, or the machine's layout, into a chained, unredactable body.

**Result.** The tests assert the actor field, and that no reason holds the key file's path, the policy file's path or a key.

**Consequence.** Card GV33's group map can make auditors from a directory group.
