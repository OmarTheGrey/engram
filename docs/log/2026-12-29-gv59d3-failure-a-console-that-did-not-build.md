---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/ui/src/App.tsx
  - test/e2e/inspector.e2e.test.ts
supersedes: none
---

**What.** A new button on the console took its words from the wrong module, and the console no longer built. Every suite had passed with it so.

**Why.** The type check run by hand was the root's alone. The console has its own, which `make lint` runs. Its unit tests load the module with the words, never the page that uses them.

**Result.** The browser tests' build failed and showed it. The import is mended, both type checks are clean, and a browser test now presses the button and reads what the server was asked.

**Consequence.** The project's own recipe is the check, not a part of it remembered. A page is only tested in a browser.
