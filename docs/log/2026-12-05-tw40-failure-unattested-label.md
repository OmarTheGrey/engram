---
date: 2026-12-05
author: claude-orchestrator
type: failure
card: TW40
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/view/src/consent.ts
  - packages/cli/test/consent-declared.test.ts
supersedes: none
---

**What.** Passing every attestation to card TW4's badge labelled a person's declaration at a terminal `unattested`.

**Why.** An in-process gate event carries no source, so the badge reads it as nobody's act; but the plane takes a declaration only from the person acting as user or from an agent it marks.

**Result.** `consentWhose` uses the badge only for an attested event and otherwise says `you, unverified`; the CLI and terminal tests caught it.

**Consequence.** None.
