---
date: 2026-12-01
author: claude-agent
type: decision
card: DEPOSIT
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/scripts/fetch_cassettes.py
  - "uv run pytest research/tests/test_fetch_cassettes.py -k packer"
supersedes: none
---

**What.** A deposit's archive is one byte-stable `<run>-cassettes.tar.gz`, built and read with Python's standard library alone (tarfile, gzip, hashlib, urllib).

**Why.** Card DEPOSIT left tar.gz or zip open. Cassettes are many small JSON files of the same shape, which a single gzip stream compresses across files, where zip compresses each file alone. The standard library reads both, so neither needs a dependency (rule 11). Members are checked by the script, never extracted by tarfile, so its extraction filters are not relied on.

**Result.** The dry run's 56 cassettes (632 KB on disk) packed to 52,835 bytes, sha256 `5a55cce0...`, twice the same bytes (sorted members, mtime 0, owner 0, mode 0644, gzip mtime 0). No dependency was added.

**Consequence.** Readers need only Python; a zip deposit would be refused by the record's check.
