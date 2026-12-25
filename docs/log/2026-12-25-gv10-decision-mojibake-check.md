---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: GV10
chapter: design
pillar: plane
hypothesis: none
evidence:
  - scripts/check-prose.ts
  - scripts/test/check-prose.test.ts
supersedes: none
---

**What.** `make lint-docs` refuses a line of a prose file (under docs/ or any Markdown file) holding a capital A with a circumflex or a tilde followed by a character from U+0080 to U+00BF, or a small a with a circumflex followed by the euro sign: UTF-8 written twice. Fenced blocks are scanned; inline code spans are not.

**Why.** The slip in `docs/architecture.md` sat inside a fenced diagram. Three committed lines quote such text on purpose in inline code, and stay. Code files are left alone: tests may hold such bytes.

**Result.** Under the lead's delegation of 2026-12-03 ("Take any decisions necessary to close open items to the best of your judgement and leave nothing to me"). The repository passes.

**Consequence.** An encoding slip in prose fails the docs gate. Known limit: real non-English text (HTML included) pairing such a capital A with a Latin-1 symbol would trip it.
