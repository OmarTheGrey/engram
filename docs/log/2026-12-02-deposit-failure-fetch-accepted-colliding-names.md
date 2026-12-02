---
date: 2026-12-02
author: claude-agent
type: failure
card: DEPOSIT
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/scripts/fetch_cassettes.py
  - "uv run pytest research/tests/test_fetch_cassettes.py -k flat_cassette_name"
supersedes: none
---

**What.** The first fetch accepted any plain relative name in a record's list, so on Windows a consistent record and archive could report success with wrong or missing bytes on disk.

**Why.** Card DEPOSIT's review (finding DEPOSIT-3) probed it: `A.json` and `a.json` left one file holding the second's bytes, `a.json.` and `a.json` one file, `nul` an empty folder, and `x` beside `x/y` a raw FileExistsError. The fetch checked the archive's members, never the folder the disk ended up with.

**Result.** A record now lists only flat lowercase `<64 hex>.json` names, the only names `pack` writes and the runner reads; the unpacked folder is checked again against the list, and any difference or disk error removes the target and the folders the fetch made and is a refusal. Seven name cases, the recheck and a disk error are tested, each leaving no `.engram/runs`.

**Consequence.** Nothing beyond this card.
