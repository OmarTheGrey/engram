# GV9 Sensitivity on items: a level and a category, the schema change, alone

Status: done on branch `gv9-round4`, awaiting review (2026-12-23); migration built as id 15, renumbered at merge if taken; due by gate D, 24 January 2027 (card PC12, docs/roadmap.md, "Phases and gates"). Paths: packages/core/src/schema.ts, packages/core/src/db/migrate.ts, packages/core/src/policy/options.ts, packages/core/test/db/schema-v2.test.ts (new), packages/core/test/unit/schema.test.ts, packages/core/test/unit/policy/load-options.test.ts, packages/runner/test/conditions.test.ts, sdk/, packages/ui/src/api/, research/engram_types/, fixtures/, docs/decisions/ (amendment to ADR 0002), docs/glossary.md, docs/log/.

Amended on 2026-12-13 for the category axis (ADR 0073, amendment of 2026-12-13, decision 30): the same pull request carries a category beside the level. The item gains an optional `category` beside `sensitivity`; the policy block gains `categories` (the closed set the policy declares) and per-category clearances; the migration leaves every existing item's body as stored, with no category, and the default category is applied at read.

From `docs/tasks/govern-plan.md`, phase 2 (ADR 0072, decisions 10 and 12; ADR 0073, decision 30 of its amendment; plan section 4, rule 9, and section 6). Lane: plane. Phase: 2. Effort: M. Read AGENTS.md (rule 5), the plan and ADR 0072 before starting, then ADR 0002 (decision D2 and its amendments), ADR 0038 (decision 6), card TW39 and `docs/log/2026-11-21-e2-8-version-bump-moves-cassette-keys.md`.

Goal: one pull request that is the schema change and nothing else (AGENTS.md rule 5): `MemoryItem` gains an optional `sensitivity` of the existing `SensitivityLevel` (`public`, `normal`, `private`, `sensitive`) and an optional `category`, a lowercase word in the same form as a purpose (`Purpose`'s pattern in `packages/core/src/schema.ts`); `schema_version` is bumped once for the persisted contracts, for both fields; a migration adds the indexed projection columns for both; `make api` and the fixtures. The category is free text in the item and checked against the policy's declared set by the loader and the gate (card GV10), since the set is the policy's, not the schema's. The same pull request carries the policy block the later cards read, `sensitivity`: `categories` (the closed set, for example `pay`, `health`, `security`, `plans`, `legal`, `performance`, `general`), `defaults` (a level and a category per scope level and class), `clearance` (per group, purpose and category, the highest level reached), and `labellers` (each pack's level and category); absent by default and refused by the loader through `NOT_BUILT_YET` (`packages/core/src/policy/options.ts`), naming cards GV10 and GV11, as card TW39 carried the Twin plan's options. No behaviour changes. Card TW11's withholds keep their own use of the level vocabulary (`packages/core/src/policy/withhold.ts`: a withhold's level says how firmly and how long it holds an item back, never a reader's bar) and take no category.

Why: the feedback asks not to reveal sensitive information (F3). Today an item holds no label for what is merely confidential (plan section 2), so nothing can be held from a reader by level. The label is a persisted field, so it is a schema change of its own (plan rule 9).

Steps:

1. Tests first. `packages/core/test/db/schema-v2.test.ts`, on SQLite and embedded Postgres: a version 1 log opens, migrates and verifies (`engram log verify` OK on a chained fixture log before and after); every stored version 1 event and item reads back byte for byte as stored, parsed as version 1 with no label; a version 2 item round-trips its label and its category, and one with neither round-trips without them; the projection columns hold them, and a version 1 item's category column is empty (its default is resolved at read, by card GV10, from the policy in force). `packages/core/test/unit/policy/load-options.test.ts`: strict, medium, permissive, twin and knowledge parse to the sha256 they had, and a present `sensitivity` block is refused naming its card. `packages/runner/test/conditions.test.ts`: C3's and C4's policy text has the sha256 it had. See each fail first.
2. The version split (see Decision): the persisted contracts (MemoryItem, MemoryEvent, LintFinding, Explanation) accept version 1 or 2 and write 2; the policy document keeps a version of its own, held at 1, so the presets and the C3 and C4 prompts do not move a byte, and no registered cassette key moves (the finding of 2026-11-21: a shared bump moved 46 keys).
3. The migration (the next free id) adds the projection columns (level and category) and their index, filled from the bodies, and rewrites no stored body: an existing item has no category, and its category column stays empty rather than holding a default, since the default is the policy's for its scope level and class and a policy may change; the hash chain commits to stored bodies and starts after the migrations that rewrote them (ADR 0038, decision 6), so a body rewrite would break every chained log.
4. `make api`; the fixtures that pin a version (`fixtures/`) regenerated by `make fixtures MSG=...` only where they record version 2 output; `docs/glossary.md` names the field. The amendment to ADR 0002 and log entries.

Absorbs: nothing.

Files: packages/core/src/schema.ts, packages/core/src/db/migrate.ts, packages/core/src/policy/options.ts, packages/core/test/db/schema-v2.test.ts (new), packages/core/test/unit/schema.test.ts, packages/core/test/unit/policy/load-options.test.ts, packages/runner/test/conditions.test.ts (expected hashes unchanged), sdk/, packages/ui/src/api/ and research/engram_types/ (by `make api` only), fixtures/ (by `make fixtures` only), docs/decisions/0002-schema-and-generated-contracts.md, docs/glossary.md, docs/log/.

MCP (plan rule 8): none in this pull request (rule 9 of the plan); card GV11 adds `memory_label`.

Depends on: GV3 (its projection columns, which this card's column joins; migration ids in merge order).

Decision: an amendment to ADR 0002: the policy document's version is its own from this card on, held at 1, since it is never persisted and C3 and C4 hash it into their prompts; persisted contracts are read at version 1 or 2, a version 1 record kept as stored. A `decision` entry.

Acceptance: `make test-one T=packages/core/test/db/schema-v2.test.ts`, then `make api-check`. The tests show a chained version 1 log verifying after the migration and the presets unchanged.

How it is shown offline, and what it needs: the tests on SQLite and embedded Postgres, no model, no network.

How it stays governed: nothing reads the label or the category yet; the policy block is refused until the cards that enforce it land.

Risks: a reader that compares `schema_version` with a literal 1 (the pi extension, the runner's conditions, the kit, `packages/core/src/plane/read.ts`'s explanations) must accept both or write 2: the card lists every literal it finds and changes only what writes a new record. A Python reader of results that pins a version: `research/engram_types` regenerated and `research/tests/test_engram_types.py` run.

Guard: plan section 4, rule 7, the second case: decisions byte for byte unchanged, and the registered bytes held by the version split: the presets' and the C3 and C4 policy text's sha256 unchanged, every cassette key unchanged, shown by the replays below and `make test-repro` on every MANIFEST row. Rerun before the pull request: each of the 14 configs in the Makefile's `RUNNER_FIXTURES` replayed (`make run CONFIG=research/configs/<name>.json`, a cassette miss an error, zero new calls) and `make bench BENCH=gatemem`. If any key moves, the card stops and says so. Pilot-run code it edits, for its `change` entry: `packages/core/src/schema.ts`, a migration.

Out of scope: every behaviour: the clearance check and the default category (GV10), the labellers (GV11), any surface; a category on a withhold.
