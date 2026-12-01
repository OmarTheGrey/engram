---
date: 2026-12-01
author: claude-agent
type: decision
card: PC1
chapter: design
pillar: research
hypothesis: H5
evidence:
  - docs/log/2026-12-01-pc3b-finding-h5p-hash-prefixes-for-pc1.md
  - docs/research/preregistration.md
  - docs/tasks/H5P.md
supersedes: none
---

**What.** H5P's tau2 split hash prefixes are corrected in the draft to airline `b22ced4d9a98` and retail `ed0580ec5257`, the files as the commit holds them, with the old prefixes named as a Windows checkout's CRLF copies.

**Why.** Card PC3's follow-up found the drafted prefixes came from a checkout with `core.autocrlf` set.

**Result.** The draft and H5P's Risks cite the finding; the harness card checks the full hashes.

**Consequence.** None for the pilot design, which already pins airline's full hash.
