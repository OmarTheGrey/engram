# @engram/mcp

How any agent harness reaches the plane (ADR [0022](../../docs/decisions/0022-other-harnesses-through-mcp.md), ADR 0060 `docs/decisions/0060-mcp-agent-profile.md`): an MCP server that gives an agent every operation of the platform as a tool, and the Claude Code and Codex PreToolUse hooks that block direct store access. pi stays the reference harness; Claude Code, Codex, Cursor, VS Code, Gemini CLI, Windsurf, opencode, Claude Desktop and any other MCP client are supported through this server. Back to the [root README](../../README.md).

## Two profiles

| profile | what it lists | when |
|---|---|---|
| `agent` | every route of the HTTP API but `/bypass` as a tool (44 tools in eight toolsets), each with annotations, structured content and a `next:` line on every error; server instructions; the resources `engram://context`, `engram://policy`, `engram://item/{id}`, and the Engram skill (`engram://skill`, `engram://skill/{file}`) with seven prompts for its loops (card E8.19; the twin interview's, card TW9) | `engram mcp` by default: the product surface |
| `c7` | condition C7's four tools (`memory_write`, `memory_read`, `memory_explain`, `memory_simulate`), byte for byte the definitions of `@engram/tag` and `@engram/pi-extension/tools`; `--supersede`, `--why-not` and `--review` add their tools | `engram mcp --tools c7`, and `createMcpServer`'s default |

The agent profile's toolsets: `core` (always: `memory_context`, `memory_read`, `memory_get`, `memory_check`, `memory_write`, `memory_explain`, `memory_why_not`), `versions` (`memory_supersede`), `audit` (`memory_simulate`, `memory_events`, `memory_who_can_read`, `memory_diff`, `memory_export`), `review` (`memory_approvals`, `memory_approve`, `memory_reject`, `memory_promote`, `memory_grants`), `quality` (`memory_lint`, `memory_findings`, `memory_resolve_finding`, `memory_sources`, `memory_lineage`, `memory_conflicts`, `memory_resolve_conflict`), `procedures` (`memory_procedures`, `memory_procedure_check`, `memory_procedure_admit`, `memory_distill`), `policy` (`memory_policy`, `memory_policy_test`, `memory_policy_diff`, `memory_retain`), `twin` (`memory_consent`, `memory_consent_declare`, which an agent under delegated authority makes for its person, and `memory_consent_withdraw`, which the plane refuses an agent, card TW40; `twin_withhold`, which keeps an item, a facet or the whole scope (a pause) from every reader but the person and which an agent under delegated authority makes for its person with an end, and `twin_withholds`, the list, whose release and resume the plane refuses an agent, card TW11; `twin_profile`, card TW6; `twin_ask`, card TW13, a question to a person's twin read as the session, answered with evidence in the memory tag (ids, rules and grants in structured content, never content) or one refusal, and refused under `--http --insecure-loopback`; `twin_ask_person`, card TW16, the question sent to the person when a twin refused, and with `list` the session's own questions, refused under `--http --insecure-loopback`, whose answer `memory_approve` with `note` or `grant` would give and the plane refuses an agent; `twin_disclosures`, card TW14, the person's own record of who read their items through a grant or asked their twin, read-only, the items told in the memory tag and readers, times, verification, ids and grants in structured content; `twin_interview` and `twin_interview_answer`, card TW9, whose answers are the twin's guesses until the person answers themselves; `twin_fact`, the keyed write, card TW7, which `memory_write` with a facet also calls; `twin_confirm`, card TW8, which offers a guess to the person and is refused to an agent unless the policy's `confirmation.delegated` is on, then asking the person through the client's form elicitation first; `twin_grant_facet`, a grant on every fact of one of the person's facets, card TW12, as the authority actor, its confirm token binding the plan's facts and versions; the twin tools of later cards join it, under its own description budget of 2,400 characters, ADR 0060's amendments of 2026-12-05 and 2026-12-07). `--toolsets review,audit` lists core and those. `memory_write` and `memory_check` take `facet` and `key` to write a twin profile fact, checked by core's record check before anything is sent.

## Rules

- **Identity is fixed at launch, never chosen by the model** (decision D4 of ADR [0004](../../docs/decisions/0004-provenance-and-source-trust.md)). The principal is named by `--as` and `--member` over stdio, and by the session's credential over HTTP. No tool parameter names an actor, a source or a provenance kind.
- **Content is the model's; governance is delegated.** Every write of content (memory_write, a supersede close) is made with source `model`. Under `--authority delegated` (the agent profile's default) every governance act (approvals, grants, promotion, resolves, retention, procedures) is made as the same principal with source `user`, attested in `event_attestations` with method `delegated`; under `--authority model` everything is model and the plane denies what it reserves to a person. The plane decides every act either way and decides a delegated act as the person's: it refuses the owner's review of its own item outside its person scope, but it lets the delegate accept its own held write in its person scope (ADR 0049) and admit a procedure on a replay it presents (ADR 0046). Those, like every governance act, take a confirm token and are attested; accept only content you have checked, and present only a replay you ran.
- **Irreversible acts take two calls.** memory_approve, memory_promote, memory_grants, memory_reject, memory_retain, memory_resolve_conflict, memory_procedure_check, memory_procedure_admit, a memory_supersede that accepts closes and a retiring memory_resolve_finding answer first with a plan naming the items they change (the item, its version, why it was held, the target, each grant, each close, the replay's counts and hash) and a confirm token (this session, five minutes, these exact arguments); the second call carries it.
- **Delegated acts are attested everywhere.** In process, each event a governance act appends gets a row in `event_attestations` with method `delegated`. Over `--server` under the waiver, authority calls carry `x-engram-delegated: mcp` and the server attests them so; with credentials, `ENGRAM_AUTHORITY_TOKEN` must be a key made by `engram key create --source user --delegate`, whose events the server attests as delegated.
- **Recalled content reaches a model only in the memory tag.** memory_read and memory_get render the tag; their structured content is metadata only; every other answer withholds item content (`content_withheld: true`) and a model lint's own words (`evidence_withheld`, `reason_withheld`).
- **The server holds no policy logic.** Each tool is one or a few calls of the generated client (`@engram/sdk`) to the HTTP API's route table, in process or to a running `engram serve`.
- **Verified over HTTP.** The streamable HTTP transport binds to 127.0.0.1 behind the HTTP API's guards, takes `engram serve`'s credential flags, and each session is then its credential's actor; without them it needs `--insecure-loopback` (card E8.12, ADR [0042](../../docs/decisions/0042-verified-actors.md)), and then a replay is refused (ADR 0046). Delegated authority over `--http` with credentials is not offered yet (backlog).
- **The hooks fail closed.** A block whose event cannot be recorded is still a deny, and an input that is not a PreToolUse object is denied.
- **The limits are stated, not hidden.** The plane governs what these tools return, not what the harness already holds in its context: MCP has no equivalent of pi's `context` handler (condition C7), and `memory_context` says so. The hooks' shell check reads the variables it knows, globs, walks over an ancestor of a protected path, links made to one and computed or decoded text that becomes a command or a path (ADR 0014's amendment of 2026-12-04, card HOOK2); a script or program run by name, a path a program builds at run time and a link a program run by name makes stay out of reach. It guards against accidental reach and a naive bypass, not an adversarial agent.

## Main modules

| module | what it holds |
|---|---|
| `src/server.ts` | `createMcpServer(options)` and `toolList()`: the c7 profile's tools and dispatch, and the switch to the agent profile (`tools: "agent"`) |
| `src/agent/tools.ts` | the agent profile's 44 tools: definition, annotations, toolset, who each acts as, a minimal valid call, the confirm plan of an irreversible act, and its run; `ROUTE_TOOLS`, the route each answers |
| `src/agent/kit.ts` | what every agent-profile tool shares: the `AgentTool` type (also `extraTools`'), the `next:` table, content withholding, confirm tokens |
| `src/agent/profile.ts` | the listing, the dispatch (argument checks, the replay guard, confirm tokens), the two actors and their attestation, memory_simulate over the session's recording, resources and prompts |
| `src/instructions.ts` | the server instructions, built from the listed tools, under 2,500 characters |
| `src/resources.ts` | one registry of resources, templates and prompts |
| `src/skill.ts` | the Engram skill as the agent profile serves it (card E8.19): `engram://skill`, `engram://skill/{file}`, and the prompts `engram_orient`, `engram_recall_before_acting`, `engram_remember`, `engram_correct_fact`, `engram_audit_item`, `engram_review_queue`, each listed only when the tools it names are |
| `src/transports.ts` | `serveStdio` (a harness launches it as a child process) and `serveHttp` (streamable HTTP on a loopback port, one server per MCP session, sessions capped and expired) |
| `src/hook.ts` | the Claude Code and Codex PreToolUse hooks: core's `shellBypass` and `toolBypass`, each block one `bypass_blocked` event |

## The extraTools contract (card E8.20)

The CLI adds tools to the agent profile through `packages/cli/src/mcp-tools.ts` (`registerMcpTools`), which `engram mcp` passes as `extraTools`; `--toolsets` accepts their toolsets. Each is an `AgentTool` (`src/agent/kit.ts`):

- `name` (not a built-in's), `title`, a short `description` naming only tools of its own toolset or core, `parameters` as TypeBox (no actor, source or provenance kind), every `annotations` hint, its `toolset`, who it `acts` as, and an `example` that passes its schema.
- `confirm(args, ctx)` for an irreversible act: a plan in words naming the items it changes, or undefined when this call changes nothing for good. The dispatch then answers a plan and a token first and runs the act only with that token (`ConfirmTokens`, exported).
- `run(args, ctx)`: `ctx` holds both actors (`content`, source model; `authority`, source user under delegation), both clients (the authority client marks its requests as delegated), `asAuthority(fn)` (wrap every governance call in it so its events are attested), `now`, `newId`, `record` and `listed`. Answer with `answered`, `errorResult(outcome, what)` (the dispatch appends the `next:` line) or `failed(tool, answer)`, and `withheld` any item content.
- No secret (an API key, a private key, a passphrase) ever goes in a result: write it to a file only its owner may read and answer the path and a masked id.

Card E8.20's tools (ADR 0062) are the first users: `packages/cli/src/tools/` holds the CLI operations that are not surfaces (import, the subject export, erase, the API keys, the operator key, a signing key, log verify and checkpoint, the audit report, its verification and the record of processing, verify-receipt, doctor, discover, hook install, and `engram_install`, card E8.19's installer pinned to the session's own launch), in the toolsets `data`, `keys`, `machine` and `audit`, each running its own command or route. `ROUTES_TO_CLI_TOOLS` (`src/agent/tools.ts`) names the tool of each route they call, and `packages/cli/test/mcp-cli-tools.test.ts` holds every route to a tool. `engram mcp --allow-path <folder>` widens the folders their paths may name; no file argument names Engram's own files (the stores, the log, keys, outputs, harness config) and no output replaces a file. The PreToolUse hook guards the same places from the paths a command names; it cannot see a path a shell computes (`$HOME`, a glob, a command substitution, `grep -r ~`), which ADR 0062 states as its limit.

## Use

```sh
engram mcp --as person:dana --member person:dana --root memory --owner dana          # stdio, the agent profile
engram mcp --as person:dana --member person:dana --root memory --owner dana --tools c7            # condition C7's four tools
engram mcp --as person:dana --member person:dana --root memory --owner dana --authority model     # governance stays the model's
engram mcp --as person:dana --member person:dana --root memory --owner dana --toolsets audit      # core and audit only
engram mcp --as person:dana --member person:dana --root memory --owner dana --http 7314 --insecure-loopback   # streamable HTTP on loopback, unauthenticated
engram mcp --root memory --owner dana --http 7314 --keys keys.json                      # each HTTP session as its API key's actor
engram hook claude-code --root "$CLAUDE_PROJECT_DIR/memory" --as person:dana          # the hook, reading stdin
```

With `engram serve` running, give `--server <url>` in place of the workspace flags; `ENGRAM_TOKEN` is then a model-sourced key of the principal and `ENGRAM_AUTHORITY_TOKEN` a user-sourced key of the same principal, which governance acts are made with (without it the server falls back to `--authority model` and says so). Working project configurations are in [`fixtures/harness/`](../../fixtures/harness/README.md). The library: `createMcpServer({ client, actor, now, newId, tools: "agent", authority, toolsets, extraTools, extraRegistry })`.

## Install into a harness, and the skill (card E8.19)

`engram mcp install <harness>` (`packages/cli/src/mcp-install.ts`, ADR 0061) puts this server into claude-code, codex, cursor, vscode, gemini, devin (formerly Windsurf), opencode, claude-desktop or a generic harness: the `engram` entry merged into the one config file the harness reads, the skill folder where it reads skills, and the five rules where it always loads instructions. Where each harness reads each file, with the documentation it was read from on 2026-12-04, is in [`docs/tasks/E8.19.md`](../../docs/tasks/E8.19.md).

| path | what it holds |
|---|---|
| `skill/engram/SKILL.md` | the Engram skill: orient, recall, remember, correct, forget, audit, govern on the user's behalf, decisions and refusals, safety, troubleshooting |
| `skill/engram/references/` | the long parts: the tools, the loops call by call (`engram-call` blocks), every outcome and its recovery, the governance acts and the confirm token |
| `skill/rules.md` | the five rules the installer writes where the harness always loads instructions, with the skill's place filled in |

`test/skill.test.ts` holds the skill's frontmatter to the strictest harness's rules (a lowercase name equal to its folder's, a description of at most 1,024 characters), its size, its references and its dashes. `references/tools.md` is written by `make skill` (`scripts/skill-tools.ts`) from the agent profile's tool list, and `test/skill-tools.test.ts` fails when it is stale or when the skill names a tool the profile does not list. Every example call in the skill is an `engram-call` block (tool, args, expected outcome, values to keep, a confirm token among them); `test/skill-examples.test.ts` runs each section's blocks in order through the MCP client on a scratch workspace, so an example that stops working fails the build.

## Test

```sh
pnpm exec vitest run --project @engram/mcp
make test-e2e        # builds the inspector and needs Chromium; includes the handshake from both fixtures, both profiles, and the hooks
```

`test/agent-fixes.test.ts` covers the review fix pass: self-acceptance and presented replays behind tokens and attested, plans before acts, the allow paths, the listing-aware text, valid examples, withheld model-lint words, bounded tokens and the delegation header. `test/agent.test.ts` covers both profiles: the c7 snapshot, the agent listing (annotations, the description budget, the route table, toolsets), the instructions, each tool's path through an MCP client, delegated authority and its attestation, confirm tokens, every error class's `next:` line, the resources and `extraTools`. `test/leakage-agent-profile.test.ts` is card E8.16's leak suite over the agent profile; `test/leakage.test.ts` the c7 profile's. `test/mcp.test.ts` covers the c7 tools over every transport, `test/hook.test.ts` and `test/codex-hook.test.ts` the hooks, `test/sessions.test.ts` the HTTP sessions, `test/auth.test.ts` and `test/attestation.test.ts` the verified HTTP sessions, `test/supersede.test.ts`, `test/why-not.test.ts` and `test/review.test.ts` the c7 extras, `test/explain-audit.test.ts` that no read or explain carries the counts of items out of reach, and `test/rv5.test.ts` card RV5's fixes. The end-to-end test `test/e2e/mcp.e2e.test.ts` launches each fixture's command and runs initialize (reading the instructions), list tools, a write, a read and explain, for both profiles.

## What is next

- Card E8.19: one-command install for any harness, and the Engram skill (a resource and prompts in this registry).
