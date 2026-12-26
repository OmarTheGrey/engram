---
date: 2026-12-25
author: claude-orchestrator
type: finding
card: GV35
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/pi-extension/src/extension.ts
  - packages/pi-extension/test/plane.test.ts
  - packages/pi-package/src/interview.ts
  - packages/pi-package/src/voice.ts
supersedes: none
---

**What.** In pi, mirroring a call's events read the whole log before and after it. A prompt makes four such calls with three scopes, so it read eight times the log, outside the guard's deadline and reported by nothing, and each prompt cost more than the last.

**Why.** The first review counted it. The scan predates the card, which put the guard on it; core already exported the seek (`lastSeq`, `eventsAfter`).

**Result.** Counted work: 44 event rows a prompt over five events and 4,004 over five hundred before; the same number over both after, on the plane's own match and on the text index. The session's bytes do not move. The pi package's interview and voice commands had the same scan and take the same seek.

**Consequence.** What pi adds to a guard no longer grows with the log.
