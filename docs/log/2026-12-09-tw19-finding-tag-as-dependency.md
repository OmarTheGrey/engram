---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW19
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/package.json
  - packages/server/package.json
supersedes: none
---

**What.** Core's acceptance test needs card TW15's label, which lives in `packages/tag`, which depends on core. Core takes `@engram/tag` as a dev dependency (as it takes `@engram/adapters`), for tests only; the server takes it as a dependency, to label drafts.

**Why.** The card's test shows "a draft labelled"; the label has one source, `twinDraftAnswer`.

**Result.** No runtime import of tag in core; workspace packages are not listed in `docs/deps.md`.

**Consequence.** The server's dependency closure gains tag, which holds no pi import.
