---
date: 2026-12-03
author: claude-agent
type: decision
card: CDEL
chapter: design
pillar: plane
hypothesis: none
evidence:
  - docs/decisions/0059-conditional-delete.md
  - packages/core/src/adapter.ts
supersedes: docs/log/2026-12-03-cdel-decision-digest.md
---

**What.** The digest stays the item's: edits to what the plane does not read are not added to it (review finding CDEL-8).

**Why.** A frontmatter key outside `engram:`, an unknown key under it (stripped on parse), a YAML comment, line endings (Letta) and Mem0's memory text leave the item, and so the digest, unchanged, so such an edit is deleted with the record.

**Result.** Adding them would make each adapter digest bytes the contract does not show, and the plane could not judge them; nothing registered would move either way. ADR 0059 decision 2, ADR 0010's amendment and both residue limits now say which edits these are.

**Consequence.** Nothing else.
