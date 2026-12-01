---
date: 2026-12-01
author: claude-agent
type: decision
card: E2.16
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/policy/secrets.ts
  - packages/core/test/unit/policy/secrets.test.ts
supersedes: none
---

**What.** The ref is scanned as a field of its own after the content, never joined to it; the scan stops at the first deciding match, so a content deny names the content alone; each field beyond the scan limit fails closed under its own name; a rewrite that changes only the ref is judged again; `max_content_bytes` stays the content's.

**Why.** Joining the two would let a match straddle them and would change every content-only reason, which fixtures and h1-redteam hold. A changed ref is new text shown to readers. The byte limit is a size budget for content, which a ref is not.

**Result.** Content-only reasons are unchanged; h1-redteam reran to the same sha256.

**Consequence.** The injection screen still reads content only (its own finding entry). If wrong, the cost is a reason wording, nothing a registered row reads.
