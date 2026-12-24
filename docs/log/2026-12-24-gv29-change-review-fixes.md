---
date: 2026-12-24
author: claude-orchestrator
type: change
card: GV29
chapter: design
pillar: research
hypothesis: none
evidence:
  - docs/research/preregistration.md
  - research/tests/test_prereg.py
  - docs/log/2026-12-24-gv29-change-govern-proposals.md
  - docs/log/2026-12-24-gv29-finding-for-the-record.md
supersedes: none
---

**What.** The review's findings closed. Blocking: the GV29 preamble now states its exception to the Seeds rule's single run (P9 ten runs a judged cell and three a sweep rate, P11 at least five and a bootstrap seed of its own, P10's fast-check seeds from each test's name). Smaller: P9's Against the claim names the not judged outcome; P11's says its unpaired interval comparison is descriptive and decides nothing; the finding entry counts four gaps; the change entry states the guard rerun. The perf-budget wording gap goes to card GV30 (a finding). The registers-nothing test stays: the sha256 pins hold registration.

**Why.** The independent review of card GV29.

**Result.** Two new tests failed first, then pass; `research/tests/test_prereg.py` 36 passed. The registered sha256 pins still hold. Pilot-run code edited: none. Registered bytes: no registered line, config, fixture or result moved.

**Consequence.** None beyond the proposals' text.
