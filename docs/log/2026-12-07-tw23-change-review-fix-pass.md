---
date: 2026-12-07
author: claude-agent
type: change
card: TW23
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - make test-one T=packages/ingest/test/git.test.ts
  - packages/core/test/unit/ingest.test.ts
supersedes: none
---

**What.** Nine review findings on the git and review readers, fixed.

**Why.** A review of the branch found a repository's own config could make `git log` run a signature verifier, and message bytes could break the parse.

**Result.** git now runs with signature display and every verifier program off, and its output is split on NUL, which no message holds. Count rows are screened as prompts are, cached, and stated once; a changed count names the item it replaces. Logins match in any case, `gh api --paginate` output is read, a non-repository is refused as one, and `--email` or `--login` without its source is refused. The kind a record is staged as is decided in core (`ingestKind`). The acceptance test's 13 cases pass; its control shows a planted verifier runs under plain `git log`, not under the stage.

**Consequence.** A changed count's old item stays until the person retires it.
