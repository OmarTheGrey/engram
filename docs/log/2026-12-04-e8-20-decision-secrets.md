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
  - packages/cli/src/tools/local.ts
supersedes: none
---

**What.** Where secrets go: a created API key to `secrets/<id>.key` in the workspace's `.engram` folder, or `secret_out`; an operator key or a signing key to `<home>/.engram-keys/`, or `out`. Each a new file, owner-only (0600, folder 0700, on POSIX), never written over a file. Answers give the path, the id and the masked key or the public key.

**Why.** The amendment's decision B: no secret in a tool result. The key folder lies outside the log's folder and any repository, as ADR 0051 requires.

**Result.** A key whose file cannot be made is revoked at once, so no usable key is left unknown. The suite scans every answer for each secret it made.

**Consequence.** On Windows the files take their folder's access list, as `engram operator-key create` already says.
