---
date: 2026-12-01
author: claude-agent
type: decision
card: OKP
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/server/src/workspace.ts
supersedes: none
---

**What.** The opener reads the key at once under shred and requires it there; otherwise it reads it only when the log holds a live wrapped key, and then requires it whatever the policy.

**Why.** The card says the key is loaded only under shred or when a wrapped key is present; requiring it for a log with wrapped keys keeps a surface from reading sealed content as unopenable or adopting a sealed store record as content.

**Result.** A redacting surface over a sealed log needs the key even for `engram events`.

**Consequence.** Narrows backlog row "The erasure mode per log".
