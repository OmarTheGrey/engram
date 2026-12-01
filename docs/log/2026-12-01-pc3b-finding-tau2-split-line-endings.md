---
date: 2026-12-01
author: claude-agent
type: finding
card: PC3
chapter: implementation
pillar: research
hypothesis: H5
evidence:
  - research/configs/pilot-design.json
  - research/tests/test_pilot_design.py
  - "curl https://raw.githubusercontent.com/sierra-research/tau2-bench/fc0055dc4e0a316c3f83133267fbd6faaa770992/data/tau2/domains/airline/split_tasks.json | sha256sum"
supersedes: none
---

**What.** The design pinned tau2-bench's airline `split_tasks.json` at sha256 `8249d7af...`, but what GitHub serves at the pinned commit hashes `b22ced4d...`, so `test_the_committed_design_is_what_the_script_computes` failed on a machine that fetched it. The cause is line endings: the first pin hashed card B11's Windows checkout, cloned with `core.autocrlf` true, whose working copy has CRLF (1,550 bytes); the commit's blob and the served file have LF (1,443 bytes). The JSON is the same; the commit has not moved and no LFS pointer is involved (`git cat-file -p HEAD:<path>` in that checkout hashes `b22ced4d...`).

**Why.** A pin must name the bytes the commit holds, not a checkout's conversion of them.

**Result.** The pin is now `b22ced4d...`, fetched into its own folder outside any tau2 checkout; a CRLF copy is refused by test. H5P's prefixes are the CRLF ones too: airline `8249d7af4c65` (blob `b22ced4d9a98`), retail `5f9949b833e6` (blob `ed0580ec5257`).

**Consequence.** Card PC1 and the harness card name the blob hashes.
