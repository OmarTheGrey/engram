---
id: repo-honcho-dreamer-and-deletion
title: Honcho 3.8's deriver, dreamer, peer card and deletion, re-read for porting
authors: Plastic Labs
venue: GitHub repository, verified 2026-12-05
year: 2026
tier: new
topics: [twin, consolidation, profile, erasure]
engram: [twin, plane, H3]
code: https://github.com/plastic-labs/honcho
sources_read: [gh api repos/plastic-labs/honcho (metadata, LICENSE, head commit), pyproject.toml, src/config.py, src/deriver/prompts.py, src/dreamer/specialists.py, src/dreamer/orchestrator.py (header), src/utils/agent_tools.py (grep), src/organizer/identity.py (header), src/mock_provider/main.py (header), database/init.sql, docs/v3/documentation/features/advanced/deleting-data.mdx, docs/v3/documentation/features/advanced/evidence.mdx]
---

## Claim
Honcho's background reasoning over a person is now concrete enough to port as prompts and rules (a source-indexed fact extraction, a two-source induction with a confidence ladder, a capped person card), while its own documentation rules it out as a store a governed twin could sit on, because peers and single messages cannot be deleted and deletion finishes in the background with no completion signal.

## Method
Read at head `5a6e523534e884b0b1535f423f06d91d31561750` (server 3.8.0); this note adds to `repo-honcho.md` and does not repeat it. `src/deriver/prompts.py` (`minimal_deriver_prompt`) wraps each message with an index and a target flag, takes facts only from the target's messages and makes each observation list the indices it rests on; an answered proposal counts as assent, a bare acknowledgement does not. `src/dreamer/specialists.py` holds the deduction specialist (knowledge updates and contradictions, the only one that edits the card), the induction specialist (patterns from at least two source observations) and the peer card rules. `src/organizer/identity.py` decides which accounts are one person with no model and no database.

## Key numbers
- AGPL-3.0, 8,392 stars, last push 2026-12-04 (gh api); Python 3.13 or later; PostgreSQL with the `vector` extension required (`database/init.sql`).
- Dream triggers (`src/config.py`): 50 new conclusions, 8 hours between dreams, 60 minutes idle.
- Induction confidence: low at 2 sources, medium at 3 to 4, high at 5 or more.
- Peer card: at most 40 entries, prefixes `IDENTITY:`, `ATTRIBUTE:`, `RELATIONSHIP:`, `INSTRUCTION:`; no traits, no inferred preferences.

## What Engram borrows
For TW25, the source-indexed extraction and the assent rule (Engram checks verbatim spans, which is stricter than an index). For TW26, the two-source rule with its ladder, the card caps and prefixes as facet data, and the dream triggers as runner configuration. For TW21 to TW23, the identity rules as "same person" suggestions the owner accepts. Porting text from AGPL code puts the receiving package under the AGPL when it is distributed or served; proposal TW44 in `docs/research/twin/07-integration-reopened.md` records how.

## What Engram does differently
Honcho's deduction deletes the outdated conclusion; Engram closes it with a recorded supersession and keeps the event.

## Risk to our claims
A sidecar Honcho fed with a person's items could not give a provable erasure; any use of it as a running service must be bounded to a workspace deleted whole, and the receipt must call that deletion asynchronous and unconfirmed.

## Open question
Does Honcho run on PGlite with pgvector over a socket, which would remove the native Postgres it needs on Windows (not tried)?

## Notes
A deterministic OpenAI-compatible mock provider (`src/mock_provider/main.py`) lets the server run with no model and no spend.
