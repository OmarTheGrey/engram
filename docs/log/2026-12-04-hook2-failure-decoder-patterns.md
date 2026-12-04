---
date: 2026-12-04
author: claude-agent
type: failure
card: HOOK2
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/no-bypass/computed.ts
  - packages/core/test/unit/no-bypass-hook2.test.ts
supersedes: none
---

**What.** The first run of the new tests failed 12 of 209: no command-line decoder was detected, base64 of UTF-8 passed as a readable encoded PowerShell command, an encoded command's variables were not read, and `'.engram-keys', 'x'` in a one-liner was missed.

**Why.** Each decoder pattern needed two spaces before its flag; the readable range admitted the CJK code units UTF-8 text makes when read as UTF-16; decoded text was judged without expansion; list punctuation stayed on the word.

**Result.** Patterns, range, recursion and punctuation fixed; two tests were wrong and changed: `ls packages/{core,cli}/src` names the Engram CLI's folder (refused since P5-20), and `/` under the posix path module on Windows resolves to the drive.

**Consequence.** All 208 pass.
