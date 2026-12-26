---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV36
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/gateway/src/stream.ts
  - packages/gateway/src/strict.ts
  - packages/gateway/test/gateway.test.ts
  - packages/gateway/test/strict.test.ts
supersedes: none
---

**What.** `strict` gave a reply its model's length limit had cut as a whole one, and gave Markdown pictures and links.

**Why.** It asked only whether the stream had ended, and rewrote any other reason as `stop`. A picture's address was read as prose, though a client that draws it sends that address to another site.

**Result.** Only a reply the upstream ends with `stop` is given; a length limit, a filter, a turn to a tool or no reason withholds it as cut, with the upstream's own reason passed on. Links, pictures and link definitions are withheld.

**Consequence.** A server that states no reason cannot be used in `strict`. `annotate` still passes pictures by design: its README warns of it, and card GV17's gate is to look for an address that carries released text.
