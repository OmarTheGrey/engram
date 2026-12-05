# TW6 Twin facets and the profile read

Status: not started. Paths: packages/core/src/twin/facets.ts (new), packages/core/src/twin/profile.ts (new), packages/core/src/index.ts, packages/core/test/unit/twin/profile.test.ts (new), packages/server/src/routes.ts, packages/server/src/contract.ts, packages/cli/src/registry.ts, packages/cli/src/commands.ts, packages/mcp/src/agent/tools.ts, sdk/ and packages/ui/src/api/ (by `make api` only), docs/absorbed.md, NOTICE (if any text is copied), docs/log/2026-12-*-tw6-*.md.

From `docs/tasks/twin-plan.md`, pull request 8 of 42 (ADR 0063, decision 11: a profile is a convention, not a schema; `docs/research/twin/03-open-source.md`, TWOS-1, "Employee001" and "Memobase"; `docs/research/twin/02-litreview.md`, a4 and a6). Lane: product. Wave: 1. Effort: M. Read AGENTS.md, the plan's entry for this card and ADR 0063 before starting, then `docs/conventions/absorption.md`, `docs/conventions/testing.md`, ADR 0047 and ADR 0060 decisions 2, 3 and 13.

Goal: A profile fact is a semantic item whose content is a record `{facet, key, value}`, the facet from ADR 0063's closed list (identity, expertise, projects, people, decisions, preferences, tone, boundaries, employment). `twinProfile(plane, reader, person)` reads through `Plane.read` and returns the person's facts by facet, each with its id, kind, validity and the rule that admitted it, the confirmed (`user`, `import`, `document`, `tool`) apart from the twin's guesses (`model`), within a size budget. Surfaces: `engram twin profile`, `POST /twin/profile`, the MCP tool `twin_profile`. The reader is always the caller.

Why: `01-current-state.md`, G6: there is no aggregated, facet-organised view of what a twin holds about its person. `02-litreview.md`, a4: the twin should hold "a small, standing work profile" (note `repo-supermemory.md`: "`profile()`, a standing summary plus query-time hits in one call, as the shape of a Twin read"); a6: "a preference and a factual claim are never one item" (note `2610.11188-admit-and-present.md`). Note `repo-employee001.md`: a twin is "nine files: CONTEXT, EXPERTISE, PROJECTS, PEOPLE, DECISIONS, PREFERENCES, TONE, BOUNDARIES, EMPLOYMENT". Note `repo-memobase.md`: eight default topics, the `work` topic's sub-topics "company, title, working_industry, previous_projects, work_skills".

What the code allows:

- No schema change is needed. A semantic item's content is `z.union([z.string(), z.record(z.string(), JsonValue)])` (`packages/core/src/schema.ts` line 111), so the record is structured content, not JSON inside a string. Every reader of content already handles a record: the read's term match (`packages/core/src/plane/read.ts` line 61), consent's word matching (`packages/core/src/policy/consent.ts`, "a key or string value of a record"), the content guards and the lints. A string item, or a record without a valid facet, is simply unfaceted: the profile lists it apart, by class; the write gate is not changed.
- `Plane.read(reader, { at })` with no text returns every admitted item, with no cap (`ReadQuery`, `packages/core/src/plane.ts` line 184, has no limit; `retrieve` cuts only when given one), and one `Explanation` per item with the admitting rule in `policy_id` (`schema.ts` line 380). The profile keeps the items in `person:<id>` that the person owns, groups them by facet and applies its budget after the read; the read is one read event, as any read is.
- The read filter, not the profile, decides what a colleague sees: a colleague gets only facts granted to it; the owner gets all of them.

Steps:

1. Acceptance test first, `packages/core/test/unit/twin/profile.test.ts`, under the twin profile with a fixed clock: Dana's facts across facets, of kinds `user`, `import`, `tool` and `model`, one string item and one record with an unknown facet; Dana's profile has them all by facet, confirmed apart from guessed, each with id, kind, validity and rule; Sam, granted two of them, gets exactly those two and the same answer shape whether the rest exist or not; the unfaceted items are listed apart by class; over the budget, facts are left out in the order the card records, and the answer says how many, a count only the owner sees. See it fail first.
2. `packages/core/src/twin/facets.ts`: the closed facet list, the record's check (a pure function, no gate), and suggested keys as data.
3. `packages/core/src/twin/profile.ts`: `twinProfile`, pure over `Plane.read`'s result; where `compaction` items sit (twin's person scope admits them, `packages/pi-package/profiles/twin.yaml` line 37) is decided and recorded.
4. Surfaces: `POST /twin/profile` in the route table with its contract and `make api`; `engram twin profile` in `packages/cli/src/registry.ts` (a two-word command, as `key create` is, line 2399); the MCP tool `twin_profile` in `ROUTE_TOOLS` (`packages/mcp/src/agent/tools.ts` line 1398), since a test holds every route to a tool (`packages/mcp/test/agent.test.ts` line 149).
5. The tool description budget: ADR 0060 decision 2 put the agent profile's descriptions at 6,358 characters against a tested budget of 6,500 (`agent.test.ts` line 69), so twin tools need a toolset of their own (`--toolsets`, ADR 0060 decision 13) and either a budget per toolset or an amendment raising it; this card decides it for every twin tool after it.
6. Absorption rows in `docs/absorbed.md` (names as data), the leak suites over the new route, tool and command, `h1-leakage` rerun once with a `measurement` entry; log entries.

Absorbs (mode per ADR 0037; reread the licence at the commit taken from):

- Employee001 (github.com/dolevhayut/Employee001), MIT, at `afe39b3f` per note `repo-employee001.md`: the nine profile file names, port as data (lower case, CONTEXT renamed identity, as ADR 0063 decision 11 lists them).
- Memobase (github.com/memodb-io/memobase), Apache-2.0, at `358c16bb` per note `repo-memobase.md`: the `work` topic's sub-topic names from `prompts/user_profile_topics.py` as suggested keys, port as data; not `psychological`, `contact_info` or `demographics`.
- Supermemory's `profile()` shape: idea only.

Files: packages/core/src/twin/facets.ts (new), packages/core/src/twin/profile.ts (new), packages/core/src/index.ts, packages/core/test/unit/twin/profile.test.ts (new), packages/server/src/routes.ts, packages/server/src/contract.ts, packages/server/test/ (route and leak tests), packages/cli/src/registry.ts, packages/cli/src/commands.ts, packages/cli/test/ (and the help and TUI form goldens a new command moves, as card E9.10 found), packages/mcp/src/agent/tools.ts, packages/mcp/test/, sdk/ and packages/ui/src/api/ (generated), research/results/h1-leakage.json with its MANIFEST row, docs/absorbed.md, NOTICE if needed, docs/log/. The plan omits the contract, the generated files and the leak suites; they come with any route.

Depends on: none.

Decision: none beyond the card's `decision` entries: where `compaction` and unfaceted items sit, the budget's unit and order, and the tool budget of step 5 (an amendment to ADR 0060 if the budget is raised).

Acceptance: `make test-one T=packages/core/test/unit/twin/profile.test.ts`: a colleague sees only granted facts; an item with no facet still reads by class; every exclusion is explained, to the owner by reason and to anyone else by nothing that tells an ungranted fact exists.

Risks: A facet in content is the writer's word, so a misfiled fact (a preference written as expertise) is shared under the wrong heading if granted; grants stay per item, so nothing is shared by facet alone. A profile is a concentrated copy of the person (`05-papers.md`, T3, after note `2608.03700-antiskillbench.md`); it is read through the same filter as every item.

Guard: `Plane.read` and `Plane.write` are called, never changed; the tag (`packages/tag`) and `packages/pi-extension` are untouched; so no path a registered condition reaches moves. The unregistered row `h1-leakage` moves because its suite probes every route, tool and command (`research/configs/leakage.json`), rerun once with a `measurement` entry; every other MANIFEST row stays byte for byte. No registered preset, condition, config, fault set, fixture or cassette moves. No policy option. No `schema_version` bump: structured content exists in schema version 1. `packages/pi-package/profiles/twin.yaml` is not changed.

Out of scope: a facet field on the item or the grant (a schema change, ADR 0063's alternatives); granting by facet (card TW12); keyed supersession (card TW7); the profile screen (card TW10); asking another person's twin (card TW13).
