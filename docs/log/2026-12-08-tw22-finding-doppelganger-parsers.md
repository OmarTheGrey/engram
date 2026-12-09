---
date: 2026-12-08
author: claude-agent
type: finding
card: TW22
chapter: related-work
pillar: twin
hypothesis: none
evidence:
  - packages/ingest/src/readers/telegram.ts
  - packages/ingest/src/readers/whatsapp.ts
  - docs/absorbed.md
supersedes: none
---

**What.** Doppelganger at `681ab52c4338216b3c943ea8eeb857772411c2ad` (MIT, read from a clone) has ten adapter modules under `ingest/adapters/`; this card ported two, Telegram's JSON and WhatsApp's text export.

**Why.** Step 5 ports the formats beyond Slack that the card's synthetic fixtures cover; those two need no library and fit the reader contract.

**Result.** Not ported: LINE, KakaoTalk, Signal, Messenger and Instagram (Meta's export), a plain text export and elicited answers. Two changes from the source: the account holder is told by id (Telegram's `from_id`, WhatsApp's display name against `--me`), not by Doppelganger's `--self-name`, and WhatsApp's zoneless times are read as UTC where Doppelganger reads them in the machine's zone.

**Consequence.** The rest wait for a card with fixtures for them.
