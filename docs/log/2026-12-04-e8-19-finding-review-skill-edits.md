---
date: 2026-12-04
author: claude-agent
type: finding
card: E8.19
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/mcp-install.ts
  - packages/cli/test/mcp-install-review.test.ts
supersedes: none
---

**What.** A skill file someone edited after an install was overwritten without a backup.

**Why.** Review, M6: the installer backs up any file it changes that it did not write as it is.

**Result.** Each file is compared with the manifest's sha256; a file whose bytes differ is backed up beside itself (content-addressed) before it is replaced or removed. A file as the installer wrote it is replaced with no backup.

**Consequence.** None beyond the test.
