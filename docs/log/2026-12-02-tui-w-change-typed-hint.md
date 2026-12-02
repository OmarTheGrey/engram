---
date: 2026-12-02
author: claude-agent
type: change
card: TUI-W
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/tui/overlays.ts
  - packages/cli/src/tui/asks.ts
  - packages/cli/test/tui/__frames__/confirm-remove-80x24-default.txt
supersedes: docs/log/2026-12-02-tui-w-finding-typed-hint.md
---

**What.** The typed confirmation's hint names what is typed: "enter revokes once the id is typed", "enter erases once the person is typed", "enter removes once the holder is typed" (or "the holders"), and, for card OKP's rotation, "once the key file is typed". A request's new `typedIs` field carries the noun; "the id" stays the default.

**Why.** Review finding TUI-W-4. The superseded finding said a fix would move the key revoke and erase frames and flow tests; that was wrong. The phrase appeared only in this card's eight `confirm-remove` goldens and one assertion in `flows-surfaces.test.ts`, which still reads "the id" for key revoke.

**Result.** The eight `confirm-remove` goldens moved, the hint line only. The confirmation tests check each noun.

**Consequence.** A new typed confirmation names its word in `typedIs`.
