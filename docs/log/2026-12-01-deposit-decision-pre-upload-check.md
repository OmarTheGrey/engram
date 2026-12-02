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
  - "uv run pytest research/tests/test_fetch_cassettes.py -k check"
supersedes: none
---

**What.** The pre-upload check refuses a file holding a set provider key variable's value (names from `packages/runner/src/model/provider-keys.json`), nine provider key shapes, a credential field, a context item outside the run's benchmark, a dogfood marker (`.claude/projects`, `.engram/engram.db`, the three members' person scopes, the operator's home path), or any file that is not a cassette.

**Why.** The card requires the check but not its rules. It is a Python pattern check rather than the plane's TypeScript content guard (ADR 0039), since that guard also holds personal data, which synthetic benchmark content carries.

**Result.** It passes every committed scripted cassette folder a runner config names, and refuses each planted key, field, item and marker without printing the value.

**Consequence.** It is a floor: the procedure also asks the operator to confirm only the live run wrote the folder.
