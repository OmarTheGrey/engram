---
date: 2026-12-01
author: claude-agent
type: decision
card: TMPLEAK
chapter: design
pillar: research
hypothesis: none
evidence:
  - packages/runner/src/conditions.ts
  - packages/runner/test/temp-leak.test.ts
supersedes: none
---

**What.** pi's model runtime gets an in-memory credential store and `modelsPath: null` (pi's own in-memory catalogue), rather than an agent folder of its own removed after dispose, or a path removed last.

**Why.** pi's late writes are pending catalogue and credential refreshes that `dispose()` does not await; any folder pi may write to can be recreated after removal, whatever the order of removal. With no file store pi writes nothing, so there is no race to win. pi-ai 1.3.0 exports `InMemoryCredentialStore`, and pi 1.3.0's `ModelRuntime.create` takes both options. No session reads a stored key (models come from a registered native provider), and pi reads an absent `models.json` as an empty one, as before.

**Result.** The cwd holds nothing after a session is built, run and disposed; every committed cassette still hits.

**Consequence.** If a later pi version needs a file store here, the temp-leak tests fail first.
