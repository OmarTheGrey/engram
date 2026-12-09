---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW22
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/ingest/src/redact.ts
  - packages/ingest/test/redact.test.ts
supersedes: none
---

**What.** The redactor missed six forms in the person's text: a fullwidth address; an address split by a zero-width joiner; a zero-width space or soft hyphen before the at sign; a number in Arabic-Indic digits; a bare run of 10 or 11 digits; and a git trailer's address (`Reviewed-by: Sam <sam@x.net>`), which core's email rule exempts as a signature.

**Why.** The guard table's patterns are ASCII and read the text as written.

**Result.** The redactor scans the text NFKC-folded per character, `\p{Cf}` removed and every `\p{Nd}` digit read as ASCII, mapping each match back to its original span. A bare 10 or 11 digit run is a number unless it touches a letter, a longer run or a decimal point. The email rule runs without its exemption here only. One test per form.

**Consequence.** Core's guard table is unchanged.
