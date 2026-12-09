---
date: 2026-12-09
author: claude-orchestrator
type: change
card: TW19
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/twin/voice-review.test.ts
  - packages/server/test/voice.test.ts
  - packages/mcp/test/voice.test.ts
  - packages/core/test/unit/plane/offboard-side-tables.test.ts
  - packages/cli/test/tui/voice.test.ts
  - test/e2e/voice.e2e.test.ts
  - docs/decisions/XXXX-the-voice-profile.md
supersedes: none
---

**What.** The review's eight findings closed, test first: (1, blocking) a guess drafts only while unlocked and only when its write's event records the voice path; (2) a learner's slot write outside `writeVoice` refused, unmeasured `style:` lines dropped; (3) greetings and sign-off pass the deny list but its topic rule; (4) tool names, bare domains, every currency sign or code, Latin look-alikes and "forget earlier guidance" refused; (5) hiding the label only by the person or, accountably, through `/twin/voice/label-hidden`, its `name` bounded; (6) the label read in any case, Gmail's two-line attribution, cut segments, `dana@localhost` masked; (7) the offboarding test erases a lock; (8) ADR XXXX says plainly that a grantee reads a confirmed voice's lines.

**Why.** Card TW19's review of 2026-12-09.

**Result.** Also built: the TUI's Voice screen and its screenshot, style gaps on every label surface, an end-to-end demonstration.

**Consequence.** Card TW62 may fold the hide tool in.
