---
date: 2026-12-02
author: claude-orchestrator
type: failure
card: none
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/scripts/h2_cedar_properties.py
supersedes: none
---

**What.** In the full `make test-repro` of 2026-12-02, `h2_cedar_properties.py` exited 4: fetching the pinned cvc5 release failed with `SSL: CERTIFICATE_VERIFY_FAILED` (unable to get issuer certificate) in a worktree without it under `.engram/upstream`.

**Why.** Python's certificate store on this Windows machine lacks an issuer the release host's chain needs; the script fetches with `urllib` and the default context.

**Result.** The row reproduced once the same pinned cvc5 was copied in (the script checks its sha256 against the config's pin either way).

**Consequence.** A fresh clone on such a machine cannot run this row until the certificate store is fixed or cvc5 is placed by hand; a later card could fetch through the system store (for example `truststore`) or document the manual placement.
