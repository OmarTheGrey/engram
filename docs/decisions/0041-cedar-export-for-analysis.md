# ADR 0041: Policy is exported to Cedar for analysis and checked against it; the typed evaluator stays the authority

Status: accepted, 2026-11-21, under the lead's delegation of that day (`docs/tasks/lead-decisions.md`, item 52, option a); the lead may overturn it
Deciders: the orchestrating session, under the lead's delegation of 2026-11-21; drafted by the absorb plan (`docs/tasks/absorb-plan.md`, card E2.12)
Supersedes: nothing. It amends ADR 0006, which deferred Cedar to after the thesis.

## Context

- **ADR 0006 chose typed policy objects** evaluated by one pure function, and noted Cedar as "a credible v2 for the company": adopting it then would have added a language, a build step and a second explanation format.
- **What the typed policy lacks.** There is no independent statement of what the evaluator should do. The property tests check it against an oracle written by the same people.
- **What changed.** Cedar ships as a WebAssembly package (`@cedar-policy/cedar-wasm`, Apache-2.0) that runs in Node with no build step, and it has a formal semantics and an analyser that can prove statements about a policy set.
- **Constraints.** Rule 1 keeps policy logic in core. Core has three runtime dependencies (`zod`, `yaml`, `postgres`) and should gain none. Every decision must still carry Engram's own reason.

## Decision

1. **Export only.** A pure function in core, `exportCedar(policy)`, returns a Cedar schema and policy set as text. Core gains no runtime dependency.
2. **A differential test.** A property test generates actors, items and times, decides each request with `evaluateRead` and `evaluateWrite` and with the Cedar engine on the export, and requires agreement for the three presets. The Cedar package is a development dependency of that test.
3. **The evaluator is the authority.** Engram's decisions, reasons and events come from the typed evaluator. A Cedar policy is never loaded as input.
4. **A disagreement is a finding.** It is logged with its seed. The evaluator is changed only through its own card, with its own tests, never to make this test pass.
5. **Stated scope.** Grants are flattened at export, so agreement is claimed modulo grants. The test names every class of request it excludes and why.
6. **Analysis is a later step.** Proofs with Cedar's analyser (for example, that strict never allows a read medium denies) are a follow-up card once the export is trusted.

## Alternatives considered

- **Adopt Cedar as the evaluator.** One language with a formal semantics. It would replace the unit the invariants target, change every reason string, and put a WebAssembly engine in the write and read path.
- **Open Policy Agent and Rego.** Widely used, and a general-purpose language with no comparable analyser for this purpose.
- **A hand-written second evaluator.** An independent check with no dependency, written by the same people with the same blind spots.
- **Stay with ADR 0006's deferral.** Costs nothing. The thesis then has no independent check of its central function.

## Consequences

- Card E2.12 follows. It is on the product lane and is among the first cards cut if the plan runs late.
- A new development dependency, pinned exactly, in `docs/deps.md`.
- The export is also a feature: an organisation that uses Cedar can read Engram's policy in a language it knows.
- The translation of validity windows and time is the likely source of early disagreements.

## Sources

- ADR 0006.
- `docs/research/absorb/02-policy.md`; `docs/research/absorb/15-formal.md`.
- The Cedar language reference and its analysis papers.
- `docs/tasks/lead-decisions.md`, item 52.

## Amendment (2026-12-01, card ADRC): what the export refuses, and the analysis built

Decision 5 states one limit, grants flattened. Since this ADR was accepted, the cards that added policy options decided, each in its own card, that the export translates an option faithfully or refuses the policy, and never exports a gate that disagrees with the evaluator (`refuseUntranslatable` and the header comment of `packages/core/src/policy/cedar.ts`): content guards and trust options turned on are refused; a declared consent opt-out is refused (card E9.12, ADR 0052); `grants.expiry_cap: on` is refused (card E2.21, ADR 0034's amendment of 2026-11-28); an option still in `NOT_BUILT_YET` is refused (card E2.14; the table is empty since card E9.13); `erasure.mode` exports `redact` as if absent and `shred` with a header line naming it as not exported (card E9.13, ADR 0051's amendment of 2026-12-01, item 7); an approval block is exported with a header line saying its routes are not exported (card E2.19, ADR 0053, decision 8); `procedures.safety_scan`, `procedures.drift` and the lints, which decide no read or write, are exported as if absent. ADRs 0052 and 0053 cite this ADR for that rule ("exports faithfully or refuses", "ADR 0041's list of what is not"); this note is what they cite, and it holds. Decision 6's analysis is built: card E2.18 proves the presets' properties on the export with Cedar's symbolic compiler (`make verify-policy`, `research/results/h2-cedar-properties.json`). The consequence that an organisation using Cedar can read Engram's policy holds for a policy the export accepts: the shipped twin and knowledge profiles set `grants.expiry_cap: "on"` and are refused. Recorded by card ADRC (`docs/decisions/consistency.md`, pairs C3 to C7); nothing new is decided.
