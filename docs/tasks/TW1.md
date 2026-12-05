# TW1 An import keeps its importer's source

Status: done on branch tw1-import-source, awaiting review. Paths: packages/core/src/portable.ts, packages/core/src/plane/write.ts, packages/core/src/export/otel.ts, packages/cli/src/commands.ts, packages/cli/src/tools/workspace.ts, packages/core/test/unit/portable-import.test.ts, packages/cli/test/twin-import-source.test.ts, docs/log/2026-12-05-tw1-*.md.

From the twin research probe of 2026-12-05 (`docs/log/2026-12-05-tw1-finding-import-launders-model-content.md`). Lane: product (Twin). Effort: S. Read AGENTS.md, `docs/conventions/testing.md`, ADR 0004 (decision D4 and its import amendments), ADR 0021 (decision D4), ADR 0049, ADR 0060 (decision 4, delegated authority) and ADR 0062 (decision 5, the import's actors) before starting.

Goal: An imported row's provenance kind is the least trusted of three things: the kind the row claims, `import`, and the importer's own source. A row an agent imports (an importer of source `model`) is the agent's own content, `model`, so every existing rule for model content applies to it with no new rule: it carries no grants (ADR 0004 and ADR 0021, decision D4), it does not enter a role scope, and so on. A person importing at the CLI (source `user`) imports exactly as before.

Why: Through the MCP agent profile under delegated authority (ADR 0060), with the twin profile as policy, an agent session took its own text past decision D4, every step allowed, in process and over `--server`: it wrote the text to a file in the pasted Claude memory list format; `memory_import {claude: <file>}` wrote it as `import:person:dana`, kind `import`, a candidate (`profile.twin/write/person`); `memory_promote {review: true}` with its confirm token accepted it as the owner (`engram/promote/owner-person`, attested `delegated/person:dana`); `memory_grants` granted it to bob (`engram/grant/change`); bob's `memory_get` and `memory_read` returned it (`profile.twin/read/grants`). The same text written by `memory_write` is `model` and its grant is denied (`engram/write/grant`). The importing session's source was dropped: the tool passed its content actor (source `model`) as the importer, the CLI gave each pasted row the claim `import`, and core's `importedWrite` read only the row's claim.

Sources: `packages/core/src/portable.ts` (`importKind`, `importActor`, `importedWrite`, `servedImport`); `packages/core/src/plane/write.ts` (`withPlaneProvenance`); `packages/core/src/policy/promotion.ts` (`leastTrusted`, the trust order of ADR 0004); `packages/cli/src/tools/workspace.ts` (`memory_import`); `packages/cli/src/commands.ts` (`importCommand`, `importRows`).

Steps:

1. Tests first. `packages/cli/test/twin-import-source.test.ts`, from the probe: under delegated authority and the twin profile, the five steps end with the grant denied by `engram/write/grant` and bob reading nothing, in process and over `--server`; an agent's bundle import, its rows claiming `user`, is `model`; a person's `engram import --claude` is unchanged (kind `import`, acceptance and grant allowed, bob reads it). In `packages/core/test/unit/portable-import.test.ts`: the kind for every (claim, importer source) pair, the reason, a user-sourced importer unchanged, and the grant refused after acceptance through the Plane. See each fail first.
2. `importKind(claimed, importer?)` takes the importer's source into the least trusted; `importedWrite` gives the import actor that source and the item the row's own ceiling as its claim.
3. `withPlaneProvenance`: when an import actor's source is less trusted than the item's claim, the reason says "provenance set by the plane: source <kind>, the importer's, less trusted than <claim>" (AGENTS.md rule 3); the OTEL export keeps the clause.
4. The CLI names its importer's source, `user`; the import report states the kind the plane recorded.
5. `memory_import`'s description and result tell the agent its rows are its own content and cannot be granted, with a `next:` line to the person's own `engram import`; the skill's governance reference says so.
6. ADR amendments (0004, 0021, 0049, 0062), `docs/decisions/consistency.md`, AGENTS.md and CLAUDE.md, `docs/bundle.md`, log entries.

Files: packages/core/src/portable.ts, packages/core/src/plane/write.ts, packages/core/src/export/otel.ts, packages/cli/src/commands.ts, packages/cli/src/tools/workspace.ts, packages/mcp/skill/engram/references/governance.md, the two test files, docs/decisions/0004, 0021, 0049 and 0062, docs/decisions/consistency.md, docs/bundle.md, AGENTS.md, CLAUDE.md, docs/log/.

Depends on: Nothing unmerged (cards E9.8, E9.9, E8.18 and E8.20 are merged).

Decision: decided by the orchestrating session under the lead's delegation of 2026-12-03 (`docs/log/2026-12-05-tw1-decision-import-keeps-importer-source.md`): the kind is the least trusted of claim, `import` and the importer's source. Rejected: refusing a delegated owner's acceptance, and refusing delegated grants on content a session imported.

Acceptance: `make test-one T=packages/cli/test/twin-import-source.test.ts`, with the core, cli, mcp and server vitest projects, `make test-invariants`, `make lint` and `make lint-docs`.

Must not move: no registered preset, config, fixture, cassette or MANIFEST row. No research config, runner or fixture generator imports through `importedWrite`.

Out of scope: a grant on an item that is still a candidate, which the gate allows though no grantee can read it until it is accepted (`docs/log/2026-12-05-tw1-finding-grant-on-candidate.md`, a later card); an agent under delegated authority minting itself a key (`engram_key_create`) whose source is `import` for its import actor, or `user`, and writing with it outside the MCP session, where the server takes the key's source (`docs/log/2026-12-05-tw1-finding-import-launders-model-content.md`, its last paragraph; a later card); an invariant stating that an imported item is never more trusted than its importer (the oracle sees the import actor, never the importer; recorded in the change entry).
