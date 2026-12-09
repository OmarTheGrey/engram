---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW62
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/cli/src/tools/local.ts
  - packages/core/src/plane/person-acts.ts
  - packages/cli/test/agent-key-source.test.ts
supersedes: none
---

**What.** A key that outranks the agent, made with `as_person`, is recorded in the log by `POST /keys/record` (`engram/key/minted`: id, actor, source, end, never the key); a key the plane does not record is revoked at once. Without `as_person` the tool still refuses an import key, now naming `as_person`.

**Why.** A key file is outside the log, so without a record the act could carry no attestation, plan or notice.

**Result.** The key goes to an owner-only file and is never answered, as card E8.20 requires.

**Consequence.** An agent holding such a key can write above `model` afterwards; the notice of its making is the record the person sees.
