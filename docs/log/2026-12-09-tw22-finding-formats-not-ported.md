---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW22
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/ingest/src/readers/line.ts
  - packages/ingest/src/readers/signal.ts
supersedes: none
---

**What.** Of Doppelganger's chat parsers beyond Telegram and WhatsApp, KakaoTalk (four layouts across Android, iOS, Windows and a macOS CSV) and Messenger and Instagram (Meta's shared parser, 394 lines: mojibake repair, two download shapes, duplicate removal) are not ported. `textexport.py` is helpers shared by LINE and KakaoTalk, not a format.

**Why.** Each needs a fixture for every layout it claims, or it claims too much; time went to the blocking fixes first.

**Result.** LINE and Signal are ported, each with a synthetic fixture, a fail-closed check, an absorbed row and tests; the LINE port carries textexport's helpers.

**Consequence.** A follow-up card can port KakaoTalk and Meta's exports into the same reader contract.
