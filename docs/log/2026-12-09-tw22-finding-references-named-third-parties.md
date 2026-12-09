---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW22
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/ingest/src/sources.ts
  - packages/ingest/src/readers/telegram.ts
  - packages/ingest/test/mail.test.ts
supersedes: none
---

**What.** Two third-party identifiers reached a grantable row through `provenance.ref`, not its words: the file name in the locator (a WhatsApp export is saved as "WhatsApp Chat with +20 100 999 8888.txt") and Telegram's `chat:<id>`, a personal chat's id being the other person's account id.

**Why.** The count of identifiers in grantable rows read only the content, so it still said zero.

**Result.** A multi-party source's file name, and a Telegram chat's id, appear in the reference as `h-` and the first twelve hex digits of their sha256, stable per name. `in_grantable` counts identifiers in the reference's locator too, and a test shows a planted one counted.

**Consequence.** A grantee who sees a reference learns which source and place, never with whom.
