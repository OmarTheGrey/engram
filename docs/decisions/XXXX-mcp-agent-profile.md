# ADR XXXX: The MCP server's agent profile: every operation as a tool, under delegated authority

Status: proposed, 2026-12-04
Deciders: drafted by card E8.18; for acceptance under the lead's delegation
Supersedes: nothing. It builds on ADR 0022 (other harnesses through MCP; condition C7) and amends it (a dated amendment there), on ADR 0004 decision D4 (the agent's calls are labelled source model), ADR 0015 and decision D13 (one definition of the tools a model sees), ADR 0009 decision D11 (the memory tag), ADR 0026 and ADR 0049 (who may review), ADR 0042 (verified actors, the attestation side table), ADR 0046 (replay validation; a dated amendment there), ADR 0047 (by-id reads answered as unknown alike), ADR 0053, 0055, 0057 and 0058 (the approval queue, findings, the scope diff and knowledge as projections the routes serve).

## Context

The lead asked on 2026-12-04: "i want you to overhaul the mcp to be extremely agent-native and have it so that engram is fully usable easily by any agent harness through the mcp, then create a robust skill for using engram to be given to any harness with the mcp to use the project flawlessly with no human input needed", and then: "no i dont want the mcp to leave anything to the user everything should be available to do via the agent using engram to use the platform fully without exceptions".

`engram mcp` served condition C7's four tools (`memory_write`, `memory_read`, `memory_explain`, `memory_simulate`) and three opt-in extras, as one actor with source model. An agent on Cursor, Codex, Gemini CLI or any other harness could not see which scopes it can write, the policy, the audit trail, findings, conflicts, the approval queue or the procedure queue, and every governance act (an approval, a grant, a promotion, a resolve, a retention sweep, an admission) was either missing or certain to be denied, since core reserves each to a user-sourced actor. C7's four definitions reach the runner's prompts, so their bytes cannot move (D13); C7 is run by no hypothesis (lead-decisions item 25), so the MCP's default may.

## Decision

1. **Two tool profiles.** `createMcpServer({ tools: "c7" | "agent" })`. The library's default is `c7`, which serves exactly the four tools with origin/main's bytes (a snapshot of `toolList()` taken before any change, `packages/mcp/test/c7-tools.snapshot.json`) and keeps `supersede`, `whyNot` and `review`. `engram mcp` defaults to `--tools agent`; `--tools c7` gives the four. D13 binds C7's four definitions, which the c7 profile keeps byte for byte; the agent profile is the product surface.
2. **The agent profile's definitions are its own** (`packages/mcp/src/agent/tools.ts`), reusing the names `memory_write`, `memory_read`, `memory_explain` and `memory_simulate` with richer descriptions and superset parameters; packages/tag and packages/pi-extension are untouched. Each description says what the tool does, when to use it, what it returns and what its refusals mean. The 33 descriptions take 5,859 characters together, under a tested budget of 6,500, none over 300.
3. **Every operation is a tool** (the lead's amendment, replacing the first brief's rule that left out tools the plane always denies to a model). Each route of the HTTP API has one tool (`ROUTE_TOOLS`, held to the route table by a test), except `/bypass`, which a hook uses to record a block and an agent has no use for; `/scopes`, `/viewer` and `/health` fold into `memory_context`. The CLI operations without a route (import, erase, keys, log verify, doctor, discover, installs) come from card E8.20 through `extraTools` (decision 12). The table:

   | toolset | tool | route | acts as | annotations |
   |---|---|---|---|---|
   | core | memory_context | /scopes, /policy, /approvals, /health, /viewer | content | read only |
   | core | memory_read | /read | content | read only |
   | core | memory_get | /read/{itemId} | content | read only |
   | core | memory_check | /items/check | content | read only |
   | core | memory_write | /items | content | writes |
   | core | memory_explain | /explain/{readId} | content | read only |
   | core | memory_why_not | /explain-absent | content | read only |
   | versions | memory_supersede | /supersede | content | destructive |
   | audit | memory_simulate | /simulate | none | read only |
   | audit | memory_events | /events | content | read only |
   | audit | memory_who_can_read | /who-can-read/item, /scope | content | read only |
   | audit | memory_diff | /diff | content | read only |
   | audit | memory_export | /export | content | read only |
   | review | memory_approvals | /approvals | authority | read only |
   | review | memory_approve | /approvals/approve | authority | writes |
   | review | memory_reject | /approvals/refuse | authority | destructive, confirm |
   | review | memory_promote | /promote | authority | writes |
   | review | memory_grants | /grants | authority | writes |
   | policy | memory_retain | /retain | authority | destructive, confirm |
   | quality | memory_lint | /lint | content | writes (lint events) |
   | quality | memory_findings | /findings | content | read only |
   | quality | memory_resolve_finding | /findings/resolve | authority | destructive, confirm on retire |
   | quality | memory_sources | /knowledge/sources | content | read only |
   | quality | memory_lineage | /knowledge/lineage | content | read only |
   | quality | memory_conflicts | /knowledge/conflicts | content | read only |
   | quality | memory_resolve_conflict | /knowledge/conflicts/resolve | authority | destructive |
   | procedures | memory_procedures | /procedures | authority | read only |
   | procedures | memory_procedure_check | /procedures/check | authority | read only |
   | procedures | memory_procedure_admit | /procedures/admit | authority | writes |
   | procedures | memory_distill | /distill (501) | none | writes |
   | policy | memory_policy | GET /policy | none | read only |
   | policy | memory_policy_test | /policy/test | none | read only |
   | policy | memory_policy_diff | /policy/diff | none | read only |

   Merges and splits: `memory_who_can_read` takes an item id or a scope (two routes, one question); resolving a finding and resolving a conflict stay two tools, one per route, so a route maps to one tool. Left out of the first brief's list, `--review` is no longer needed in the agent profile; it keeps its meaning for c7.
4. **Delegated authority: two actors for the one launch principal** (the lead's amendment, B). The content actor, source `model`, makes every write of content (memory_write, a supersede close), so content provenance stays honest and invariant 8 keeps its meaning. The authority actor, the same principal with source `user`, makes every governance act (approvals, grants, promotion, resolves, retention, the procedure queue and its admission). The plane is unchanged and decides every act: ADR 0026's reviewer rule still refuses a reviewer who owns or wrote the item (tested: the owner's delegated approval of her own held promotion is denied, another member's is allowed), ADR 0049 and cards E9.9b and E9.9c still bind. `engram mcp --authority delegated|model`, default `delegated` for the agent profile; `model` keeps one model-sourced actor, under which every reserved act is the plane's deny (tested); c7 is always `model`. Over `--server` with credentials, the authority actor's calls carry `ENGRAM_AUTHORITY_TOKEN`, checked at start (GET /viewer: source user, the same actor as ENGRAM_TOKEN's); without it the default falls back to `model` and says so on stderr, and an explicit `--authority delegated` is refused. Over `--http` with credentials each session is its credential's actor with source model, and `--authority delegated` is refused for now (backlog row "Delegated authority over the MCP's HTTP transport"): a session credential would need a configured delegate key, which is card E8.19's installer's to set up.
5. **Audit honesty without a schema change.** Every event a delegated act appends in process is attested in `event_attestations` (migration 6, ADR 0042) with method `delegated`, surface `mcp_stdio` (or the HTTP transport's surface under the waiver), and the launch principal, inside the same append; a content write gets no row. The table's columns are text, so the two new values widen a TypeScript union in `packages/server/src/attest.ts` and need no migration (rule 5). Over `--server` with credentials the server attests each act with the key that made it, so a delegated act carries the authority key's id and a content write the model key's (tested end to end). An auditor tells a delegated act from a person's at a terminal by that row; an act made in process by the CLI carries none.
6. **Annotations on every agent-profile tool**: `title`, `readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint: false`. A tool is read only when it changes no item; the audit read event a read appends is the record of the read, not a change. Destructive: memory_supersede, memory_reject, memory_retain, memory_resolve_finding, memory_resolve_conflict. The c7 listing's bytes are left as they are, without annotations: adding them would move the snapshot D13 holds.
7. **Results**: text content always, so every client works, and `structuredContent` on every agent-profile tool. A read's (memory_read, memory_get) structured content is metadata only: read id, rule, counts, and per item its id, scope, rank, score and rule; its text is the memory tag exactly as the c7 read renders it. Every other answer withholds item content (`content_withheld: true`, and a procedure's `skill_md`), so recalled content reaches a model only inside the tag and no answer says more than the route gave the same actor. No `outputSchema`: the routes' answers are already JSON Schema in `sdk/openapi.json`, and restating each as an output schema would be a second definition to keep exact.
8. **Errors**: every agent-profile error names what happened (the decision, rule and reason, as before) and ends with one `next:` line from a fixed table keyed by outcome (`NEXT` in `packages/mcp/src/agent/kit.ts`): deny, hold, unknown id, invalid arguments (with a minimal valid call), plane failure, not implemented (with its card), and a spent or wrong confirm token. The c7 profile's wording stays byte for byte.
9. **Confirm tokens** for irreversible acts (the lead's amendment, B): memory_reject, memory_retain and memory_resolve_finding with `retire` answer a first call with the plan in words and a token bound to that tool, those exact arguments (key order aside), this session and five minutes; the second call carries the token. A token is spent by any attempt, so a wrong call needs a fresh plan. A harness that asks its own permission for destructive tools still can, by the annotations.
10. **Server instructions** for the agent profile, built from the tools the session lists (no tool named that is not listed, tested at every toolset), 1,908 characters with every toolset, under a budget of 2,500. The c7 profile sends none.
11. **Resources**: `engram://context` (memory_context's answer), `engram://policy`, and the template `engram://item/{id}` (memory_get's tag text), from one registry of resources, templates and prompts (`packages/mcp/src/resources.ts`); card E8.19 adds its skill resource and prompts as entries (`extraRegistry`).
12. **`extraTools`**: `createMcpServer({ tools: "agent", extraTools })` lists tools card E8.20's CLI supplies after the built-in ones, under their own toolsets, through the same dispatch, checks, confirm tokens and annotations. packages/mcp cannot import packages/cli, so the CLI hands them in. A name given twice is refused. No secret (an API key, a private key, a passphrase) is ever put in a tool result: an extra tool that makes one writes it to a file with owner-only permissions and answers the path and a masked id.
13. **`--toolsets`** trims the listing for clients with small tool budgets: `core` is always listed, and any of `versions`, `audit`, `review`, `quality`, `procedures`, `policy` (and an extra tool's own) may be added; default all.
14. **memory_simulate** replays every agent-profile call that is a Plane operation the workload format holds: writes (memory_write, supersede closes), reads (memory_read), promotions (memory_promote, memory_approve) and retention sweeps, under the workload actors `agent` and, under delegation, `authority`. Audit tools append no event and are not recorded; memory_get, memory_context's scope listing, lint and the resolves are not workload operations.
15. **A replay from a self-asserted actor is refused**: under `--http --insecure-loopback` the two replay tools answer the deny the HTTP API's 403 `unverified_actor` gives (ADR 0046, decision 7; its amendment).

## Alternatives considered

- Leave out every tool the plane always denies to a model (the first brief's rule). Overturned by the lead's amendment: the agent must be able to do everything.
- One actor with source user for everything under delegation. Rejected: content the model wrote would read as the person's word, and every trust rule over provenance (invariant 8, the trust floors, the lints' missing-provenance) would lose its meaning.
- A new provenance or event field marking a delegated act. Rejected: a schema change is its own card (rule 5), and the attestation side table already records who made an event.
- `outputSchema` on every tool. Rejected for now (decision 7).
- Item content in audit answers as JSON. Rejected: it would hand a model recalled content outside the tag.

## Consequences

- Any MCP harness gets the whole platform from the server alone; card E8.19's skill teaches it, card E8.20 adds the CLI-only operations.
- The trade, stated plainly: under delegation a prompt injected into recalled content could steer an agent to a governance act. The defences are the tag (recalled content is data, and the instructions say so), the confirm tokens on irreversible acts, the plane's own rules (self-review refused, policy ceilings), the audit record of every delegated act, and `--authority model` for a stricter setup.
- The MCP surface's leak suite gains a second file for the agent profile (`packages/mcp/test/leakage-agent-profile.test.ts`), outside `research/configs/leakage.json`'s suite so the unregistered row h1-leakage does not move; a later card folds it in (backlog row).
- C7's definition and the harness claim are unchanged: the c7 profile is the four tools, and the agent profile still has no context filter, as `memory_context` states.

## Sources

- `docs/tasks/E8.18.md`, `packages/mcp/src/agent/`, `packages/mcp/src/instructions.ts`, `packages/mcp/src/resources.ts`, `packages/mcp/test/agent.test.ts`, `packages/mcp/test/leakage-agent-profile.test.ts`, `packages/cli/src/mcp.ts`, `packages/cli/test/mcp-server-source.test.ts`, `test/e2e/mcp.e2e.test.ts`
- The MCP SDK 1.32.1's `Server` options (`instructions`), `ToolAnnotations`, `structuredContent`, resources and templates
