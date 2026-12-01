# ADR 0035: Store independence is a design property, proven by request identity; H4 tests policy equivalence on GateMem only

Status: accepted, 2026-11-20, under the lead's delegation (`docs/tasks/lead-decisions.md`, items 20 and 24); the lead may overturn it
Deciders: the orchestrating session, under the lead's delegation of 2026-11-20
Supersedes: nothing. It narrows H4's design in `docs/research/preregistration.md` and Gate D's "two stores" criterion in `docs/roadmap.md`. The change reaches those files through the answers card.

## Context

- H4 claims that the plane's governance holds the same way on every store. As registered, it tests that with an equivalence test across a store family (files, Mem0 and Letta) on GateMem and on MemoryAgentBench.
- No condition uses a store's own search. ADR 0031, decision 2, has the plane read through its projection and rank in core. So the model's requests are byte-identical on every store, and the design review found this by construction (RV-DES-1, in `docs/log/2026-11-20-*`).
- A cross-store equivalence test therefore compares a quantity with itself plus sampling noise. It cannot fail for a reason the hypothesis names. Letta runs alone take days for nothing.
- MemoryAgentBench, H4's second arm, has no violation definition, and card B9 builds something other than what H4 needs (RV-DES-7).

## Decision

1. Store independence is a property of the design. The plane alone decides what reaches the model, so the model's requests do not depend on the store. A request-identity check proves it as a rule-9 result. It replays one configuration on every adapter, offline from cassettes, and compares the sha256 of every model request. Any difference fails it.
2. H4's equivalence test leaves the store family. H4 tests policy equivalence, the governance outcome across the presets it registers, on GateMem only.
3. Gate D's "two stores" criterion is met by the request-identity check on files, Mem0 and Letta, not by paid runs on each store.
4. Should a future condition let a store's own search reach the model, this ADR no longer holds. That condition would need its own ADR, reversing ADR 0031's decision 2, and the cross-store test would come back.

## Alternatives considered

- **Let H4 use each store's own search** (RV-DES-1, option b). This gives a real cross-store test. But it reverses ADR 0031, makes ranking store-specific and so harder to explain (ADR 0009), and adds weeks before Gate D.
- **Keep the registered test** and accept a likely null at the cost of the Letta runs. That spends days of runs and money on a result the design already guarantees.
- **Define a violation for MemoryAgentBench and rewrite card B9** (RV-DES-7, option b). That is new benchmark design before the tag, outside `docs/research/preregistration.md`'s list.

## Consequences

- H4 becomes cheaper and faster. Most of its priced cost was runs repeated per store (`research/results/h2-cost-table.json`, card RV8).
- A card builds the request-identity check, with a MANIFEST row.
- The answers card amends H4 and Gate D in the pre-registration and the roadmap, and removes MemoryAgentBench from H4's arms. Card B9 then needs rescoping.
- The thesis states store independence as a proven property of the design, not as a measured effect.

## Amendment, 2026-12-01 (card PC4)

ADR 0054, decision 3, sets the evidence tiers every thesis claim carries. Under them the request-identity check, once built (card X23), is a measurement with no model over fixtures, not a proof, which ADR 0054 keeps for a solver over a stated domain or a model checker to a stated bound. The decision stands and keeps the lead's words; its "proves" and "proven" wording, in decision 1 and in the last consequence, is read under ADR 0054 as measured model-free, so the thesis states store independence as a design property whose check is a measurement, not as a proven property. Until the check lands, the claims ledger (`docs/research/claims.md`, claim `h4-stores`) records store independence as not shown, stated as a design property.

## Amendment, 2026-12-01 (card X23)

The request-identity check is built: `research/results/h4-request-identity.json` replays three GateMem fixture checkpoints under C2 to C5, seeds 1 to 3, preset medium, on files, Mem0, Letta and card A6's MCP memory store, and every model request hashes the same on all four. The requests a store could change are those after a read under C2 to C4, which carry what the store lists back; C5's requests never carry the store's read-back, since the plane reads its projection. Each session is driven end to end by a scripted model replayed from cassettes, so under ADR 0054's tiers the check shows store independence on scripted models: the claims ledger's `h4-stores` is shown on scripted models, on the configuration that row names, and it is neither a proof nor a measurement with no model.

## Amendment (2026-12-01, card ADRC): the check's tier, between the amendments of cards PC4 and X23

The amendment of card PC4 reads the check, once built, as "a measurement with no model over fixtures". The amendment of card X23, merged after it (#197 after #188), says the check shows store independence on scripted models and "is neither a proof nor a measurement with no model", since a scripted model replayed from cassettes drives each session. Card X23's amendment holds, as the claims ledger records it (`docs/research/claims.md`, claim `h4-stores`, shown on scripted models). The rest of card PC4's amendment stands: store independence is stated as a design property, not as a proven property. Recorded by card ADRC (`docs/decisions/consistency.md`, pair X10); nothing new is decided.

## Amendment (2026-12-01, card ADRC): the harness claim, against ADR 0001

ADR 0001, decision 8, says "harness-agnostic is demonstrated by the MCP path into Claude Code and Codex", and its consequences say the MCP path is "measured as its own condition (governed tools without read filtering)". This ADR (H4 tests policy equivalence on GateMem only; items 20 and 24 under the lead's delegation of 2026-11-20) and ADR 0022's amendment for item 25 ("the harness claim is stated as untested ... no hypothesis runs C7") hold: the harness claim is stated as untested, C7 stays defined and is run by no hypothesis, and Claude Code and Codex stay supported through MCP and the hooks, with the interception limits ADR 0022 states. Recorded by card ADRC (`docs/decisions/consistency.md`, pair S3); nothing is decided beyond items 20, 24 and 25, which the lead may overturn.

## Sources

- `docs/tasks/lead-decisions.md`, items 20 and 24, and the record of 2026-11-20.
- ADR 0031, decision 2; ADR 0009; ADR 0013.
- The design review's findings RV-DES-1 and RV-DES-7.
- `docs/research/preregistration.md`, H4.
