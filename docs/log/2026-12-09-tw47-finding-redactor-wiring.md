---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW47
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/ingest/src/redact.ts
  - packages/ingest/test/mail.test.ts
  - packages/core/src/policy/fold.ts
supersedes: none
---

**What.** TW22's redactor built its rules from `GUARD_RULES`, so no pack reached it, and its comment said the packs would join once TW47 merged, which only `guardRulesFor` could make true.

**Why.** `guardRulesFor` returns `GUARD_RULES` itself when no pack is named; the redactor named none.

**Result.** The redactor's rules are `guardRulesFor` with every pack, its pii rows kept: a third party's Aadhaar or CPF becomes `[in-aadhaar-1]` or `[br-cpf-1]`, in ASCII, fullwidth or Arabic-Indic digits, one pseudonym for all three, and the same digits one off stay as written. Its fold now lives in core (`policy/fold.ts`), which the pack rows read too; the redactor's 108 tests pass unchanged. A nine-digit run that passes Luhn (about 8%) is now a pseudonym in a multi-party source.

**Consequence.** Core's ingest screen still scans without packs; the gate decides each staged row.
