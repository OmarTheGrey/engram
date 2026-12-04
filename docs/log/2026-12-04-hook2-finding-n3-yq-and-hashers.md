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
  - packages/core/test/unit/no-bypass-hook2-verify.test.ts
supersedes: none
---

**What.** Verification finding N3: `... | base64 -d | yq 'load(.)'` and `... | sha256sum -c` passed as data-only sinks, though each opens a file its input names.

**Why.** yq's `load()` and `load_str()`, and a hash tool's check mode, read files.

**Result.** yq is a sink only with `--security-disable-file-ops`; the hash tools only without `-c` or `--check`. Reverting fails 2 and 1 verification rows.

**Consequence.** `jq` stays a sink: it opens no file a filter names.
