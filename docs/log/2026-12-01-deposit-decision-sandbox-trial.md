---
date: 2026-12-01
author: claude-agent
type: decision
card: DEPOSIT
chapter: design
pillar: research
hypothesis: none
evidence:
  - docs/conventions/deposit.md
  - "uv run pytest research/tests/test_fetch_cassettes.py -k sandbox"
supersedes: none
---

**What.** The programme's first deposit (card PC5's) goes through the whole procedure on Zenodo's sandbox first, and is fetched back in a fresh clone, before anything is put on zenodo.org; later deposits go straight to zenodo.org.

**Why.** Card DEPOSIT left a sandbox trial open. A zenodo.org record is public and permanent, and this card made no network call to Zenodo, so the upload, the metadata form and the download URL are untried. The sandbox's records are not permanent and its DOIs (prefix 10.5072) do not resolve, so a mistake there costs nothing.

**Result.** A record's `zenodo.environment` is `production` or `sandbox`; a sandbox record must carry a 10.5072 DOI, is downloaded from sandbox.zenodo.org, and is never committed to `research/configs/deposits/`.

**Consequence.** Card PC5's operator adds one sandbox round trip before the first real deposit.
