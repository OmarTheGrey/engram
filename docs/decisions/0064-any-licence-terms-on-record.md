# ADR 0064: Any open-source licence may be used, its terms kept on record

Status: accepted, 2026-12-05, on the lead's words of that day ("licenses and stuf are no object since this is a student project with no regard to commercial licenses or otherwise this is purely a PoC of waht is possible so if theres some open source project we can make use of go for it"); the lead may overturn it
Deciders: the lead; written up by the orchestrating session
Supersedes: decisions 1 and 2 of ADR 0037 (the licence allowlist for code and for data). The rest of ADR 0037 stands: the four modes, the licence read at the source, the register, our own rules, the two-week pin and the one check. It qualifies ADR 0020 (the code is Apache-2.0) as decision 3 says.

## Context

ADR 0037 let code be copied or ported only from eight permissive licences and read everything else for ideas only, because the repository was to be published under Apache-2.0 and perhaps built on later. The Twin research of 2026-12-05 set aside several of the strongest projects on that rule alone: Honcho, Khoj and WeClone are AGPL-3.0, screenpipe is under a commercial licence, and three evaluation data sets are non-commercial (`docs/research/twin/03-open-source.md`, `05-papers.md`). Asked whether that was the best way to do things, the lead answered that this is a student project and a proof of what is possible, that licences are no object, and that an open-source project we can make use of should be used.

## Decision

1. **No licence rules a source out.** Code and data may be copied, ported or depended on from any open-source or source-available project whose licence permits the use this project makes of it: a non-commercial, academic proof of concept. That includes copyleft licences (GPL, LGPL, AGPL, MPL), non-commercial licences, and data under Creative Commons licences of any kind.
2. **The terms are kept, and kept on record.** A licence being no object means its conditions are accepted, not ignored. For every copy and port: the licence file is read at the commit taken from; `docs/absorbed.md` gains its row, naming the licence; a copied or ported file opens with a comment naming the source, the commit and the licence; and a copy, and any row whose licence is outside ADR 0037's permissive list, has an entry in `NOTICE` that states the licence and what it asks (attribution, the same licence for the file and what is combined with it, non-commercial use only).
3. **What it does to the repository's own licence.** Files this project wrote stay Apache-2.0 (ADR 0020). A file that holds copyleft code is under that code's licence, and the register is the list of such files. Copyleft code lands in a package of its own that declares that licence in its `package.json` and its README, and never in `packages/core`, `packages/adapters` or `packages/tag`, which everything else loads: the AGPL's network clause follows its code into whatever serves it, so `engram serve` and `engram mcp` load such a package only when a flag or a profile names it. The parts that are ours stay easy to tell apart. When the first such row lands, the README's licence section says that parts of the tree are under other licences and points to the register.
4. **The check.** `make lint-docs` (`scripts/check-absorbed.ts`) no longer refuses a licence. It still requires a licence named in every row, a full commit hash, a mode, landed paths that exist and, for a copy and for any licence outside the permissive list, the `NOTICE` entry.
5. **Data sets.** A benchmark or data set under a non-commercial or share-alike licence may be used for the thesis. Its pin, its place in the pre-registration and the rule that no benchmark runs unregistered are unchanged.
6. **A source with no licence at all** is still read for ideas only: with no licence there are no terms to keep, and no permission either.

## Alternatives considered

- **Keep the allowlist and build everything ourselves.** What the Twin plan did on 2026-12-05. Rejected by the lead: it leaves working code unused for a constraint that serves a commercial future this proof of concept does not have.
- **Take the code and keep no record.** Rejected. The record costs a row and a notice, it is what the licences ask, and it is the list of what to replace if the project is ever taken further.

## Consequences

- `docs/conventions/absorption.md`, AGENTS.md rule 16 and `scripts/check-absorbed.ts` follow this record.
- ADR 0063's decisions 2 and 3 (integrate no twin engine; no fine-tuning, no capture) were made under the old rule and are reopened by `docs/research/twin/07-integration-reopened.md`, in work on 2026-12-05.
- If the project is commercialised or relicensed, every register row outside the permissive list is a part to replace or to license.
- Changing this needs a new ADR and a `decision` log entry.

## Sources

- The lead's message of 2026-12-05, quoted in `docs/tasks/lead-decisions.md`, "The lead's answers, 2026-12-05"
- ADR 0037, ADR 0020; `docs/research/twin/03-open-source.md`
