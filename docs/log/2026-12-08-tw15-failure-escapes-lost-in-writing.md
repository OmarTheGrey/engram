---
date: 2026-12-08
author: claude-orchestrator
type: failure
card: TW15
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/tag/src/twin.ts
  - packages/tag/test/twin-answer.test.ts
supersedes: none
---

**What.** The first `packages/tag/src/twin.ts` did not parse: two regular expressions written as `[\p{Cc}\u2028\u2029]` reached the file as `[p{Cc}` with raw line and paragraph separators, which end a regular expression literal.

**Why.** The writing step turned `\uXXXX` into the character and dropped the backslash before `p`; a heredoc in the shell did the same to `\\`.

**Result.** Biome reported "unterminated regex literal"; the two literals were rewritten from a script with explicit backslashes. The acceptance test, already committed, holds a literal fullwidth less-than (U+FF1C) where `\uff1c` was meant: the same character, so the test is unchanged in meaning and was not edited.

**Consequence.** Check non-ASCII and backslashes after writing a file with escapes.
