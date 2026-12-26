---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: GV24
chapter: design
pillar: govern
hypothesis: none
evidence:
  - docs/design/govern-console.md
  - packages/view/src/tokens.ts
  - packages/view/test/tokens.test.ts
  - packages/ui/test/tokens.test.ts
supersedes: none
---

**What.** The console's design system: system typefaces, tokens as data, light and dark, one accent and four meanings, one sheet divided by rules, words in place of pills, hand-built SVG charts, no chart library.

**Why.** The lead asked for professional styling that does not look generated. A library would add a dependency for four chart forms, and the server's content security policy allows only its own scripts and styles.

**Result.** A test computes WCAG 2.2 contrast for every text pair in both themes; another holds the stylesheet to the tokens. No dependency added.

**Consequence.** Card GV24b moves the earlier screens to the same frame.
