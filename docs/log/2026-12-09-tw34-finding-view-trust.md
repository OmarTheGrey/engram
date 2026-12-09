---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW34
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/view/src/view.ts
  - packages/cli/src/format.ts
  - packages/cli/src/tui/screens/events.ts
  - packages/cli/test/events-attestations.test.ts
  - packages/cli/test/tui/frames-memory.test.ts
  - packages/ui/test/whose.test.ts
supersedes: none
---

**What.** The view trusted the stored JSON: `actChain` decoded a row edited to hold `\u001b` escapes into a raw ESC, which `engram events --attestations` printed as it was, and the terminal's "whose act" line drew the badge's sentence without its safe helper.

**Why.** The server checks each name when it records it, but a row in the log is only as trusted as whoever can write the database; the chain detects an edit only when someone runs `log verify`.

**Result.** `actChain` checks every `iss` and `sub` again and caps the depth at eight, falling back to null, and a claim it cannot read is told as "an act claim that cannot be shown". The TUI line goes through `oneLine`, the CLI line through a `printable` helper. Tested with tampered rows on all three surfaces.

**Consequence.** Text read back from a row is checked where it is drawn.
