---
date: 2026-12-02
author: claude-agent
type: decision
card: README
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/scripts/tui-video.ts
  - docs/design/tui-video.svg
supersedes: none
---

**What.** The video is an animated SVG written by the script, rather than a GIF or a video file.

**Why.** GitHub shows an SVG inline through an img tag, and its CSS animation plays there. Text and rectangles need no encoder (no new dependency, rule 11) and no browser. They are byte-stable on any machine, unlike Chromium's PNGs or playwright's WebM. The file is 166 KB against a GIF's megabytes, and the text stays sharp at any size.

**Result.** Each distinct row is drawn once in defs and placed by use. The frames sit stacked and a step-end CSS animation moves them. Under prefers-reduced-motion the file shows Home still.

**Consequence.** A viewer whose fonts lack box drawing gets gaps in the borders. If a GIF is wanted, it can be made from the same frames later.
