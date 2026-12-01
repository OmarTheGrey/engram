---
date: 2026-12-01
author: claude-agent
type: finding
card: PC3
chapter: design
pillar: research
hypothesis: H5
evidence:
  - docs/research/preregistration.md
  - docs/tasks/H5P.md
  - research/configs/pilot-design.json
supersedes: none
---

**What.** For card PC1: H5P's drafted tau2 split hash prefixes are those of a Windows checkout's CRLF copies, not of the files at the pin. The corrected prefixes are airline `b22ced4d9a98` (was `8249d7af4c65`) and retail `ed0580ec5257` (was `5f9949b833e6`).

**Why.** The prefixes were read in card B11's checkout, cloned with `core.autocrlf` true; the commit's blobs, which GitHub serves at `fc0055dc`, have LF line endings (`docs/log/2026-12-01-pc3b-finding-tau2-split-line-endings.md`).

**Result.** The pilot design already pins airline's full blob hash, `b22ced4d9a9850ac9aea31c53bdcb6d6009058140bd9acc7db37c1d36222ba8b`; retail's full hash is `ed0580ec52575b63fbf76568af42490da6ee7783ecb4aa81af46961291358f20`.

**Consequence.** Card PC1 writes the corrected prefixes when it restates H5's prerequisites; the harness card checks the full hashes.
