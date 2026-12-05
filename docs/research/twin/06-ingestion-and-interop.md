# 06 Ingestion and interop: how a twin is fed, and how colleagues and agents reach it (2026-12-05)

## Executive summary

Two questions: how an employee twin on Engram gets its material from a person's work, locally and with consent, and how colleagues and other agents ask it things. This builds on `docs/research/absorb/11-ingestion.md` (documents, web, audio), `12-frameworks.md` (framework seams), `18c-multi-agent-sharing.md` (agent principals and delegation) and `08-surfaces.md` (MCP, auth), and on the sibling reports `01-current-state.md` (gaps G1, G2, G5, G7) and `02-litreview.md` (cards TW-LR-7 and TW-LR-14). It does not redo them.

**The deciding fact is in the plane, not on the web.** A grant is refused, for good, on any item that ever held `model`, `compaction` or `external` content, or that was built on one (`packages/core/src/plane/write.ts`, `GRANT_HELD_UNTRUSTED_ID`, ADR 0021 decision D4). Owner acceptance never raises trust (ADR 0049 decision 4). So a twin fed by a model that paraphrases a mailbox ends up with knowledge that only the owner can ever read. A twin that colleagues can ask needs ingestion to keep a second lane: the person's **own authored words**, quoted verbatim from their sent mail, their own chat messages, their commits and their agent-session prompts, written by the import actor at kind `import`. Third-party words (received mail, other people's messages, meeting turns by others) enter as `external` and never leave the person scope. A model may select, classify and summarise, but anything it writes stays `model`, private to the owner. That **authorship test** is the core of the ingestion design, and it also answers the hardest redaction case (third parties' personal data in a person's mailbox): third-party text never reaches a grantable item, by kind, before any pattern runs.

**Ingestion sources worth supporting first**, in order of value per risk: (1) the person's own agent sessions (Claude Code transcripts under `~/.claude/projects/<project>/<session>.jsonl`, documented by Anthropic; Codex threads under `~/.codex/sessions`; pi session files, version 3, already parsed for Distill), because they are local, already on disk and mostly the person's own words; (2) ChatGPT and Claude data exports, and the existing pasted Claude memory list (`packages/cli/src/import/claude.ts`); (3) mail as mbox or EML (Gmail Takeout exports mbox with an `X-Gmail-Labels` header), parsed with postal-mime (MIT-0, zero dependencies; mailparser's own README now says it is in maintenance mode and points to postal-mime); (4) calendars as ICS (ical.js, MPL-2.0, depend only); (5) Slack exports (plain JSON, no library needed) and git history (the `git` binary the Letta adapter already requires, no library). Teams needs tenant-admin application permissions (`Chat.Read.All`) for its export API, so it is a harness MCP server's job, not Engram's. Screen and browser capture are out of scope: the leading local tool (screenpipe) is now under a commercial licence and OpenRecall is AGPL-3.0, and both capture third parties wholesale with no author signal.

**Connectors: pull through the harness, do not own them.** Airbyte and Nango are under the Elastic License 2.0 (ideas only), Composio needs a hosted API key, LlamaIndexTS is archived. The harness already holds Gmail, Slack, Drive and Microsoft 365 MCP servers with the person's own consent and credentials. Engram should offer an ingest tool the person's agent calls with what it fetched, and accept that such content is `model`-sourced (ADR 0027 decision 5), so private. The grantable lane comes only from files the person exports and imports with `engram ingest` on their own machine.

**Interop.** MCP 2026-07-28 deprecates Sampling, moves server-to-client requests to Multi Round-Trip Requests, makes tasks an extension and adds `server/discover` for server identity; it also has an Enterprise-Managed Authorization extension built on the ID-JAG grant (an IETF OAuth working group draft, revision 06, 2026-10-30, which uses RFC 8693 token exchange). A2A is at 1.0.1 (2026-05-28); its agent card carries `securitySchemes`, `securityRequirements`, `skills` and optional JWS `signatures` over an RFC 8785 canonical form, and an authenticated extended card. Identity drafts for agents (WIMSE AIMS, AAuth, on-behalf-of) are individual or early working-group documents; RFC 8693 (`act`, `may_act`) and identity chaining (in the RFC Editor queue) are the stable pieces. Microsoft Entra Agent ID gives agents directory identities with owners and sponsors, and Microsoft's own "DigitalMe" twin answers colleagues in Teams and Outlook with a label on each message. EU AI Act Article 50(1) (inform a person they are talking to an AI) applies from 2 August 2026; the voluntary Code of Practice on marking and labelling was published on 10 June 2026.

**Proposed design, in brief.** (1) A new `packages/ingest` (readers, an authorship classifier, a source cache, no policy, no model) driven by `engram ingest scan | stage`, writing every row as a governed candidate through the generated client, as `engram import` does; extraction by a model runs where Engram's other model calls run (`packages/runner` with `packages/model`, seeded and cached, as card D2's induction does), never in core. (2) A `twin_ask` MCP tool and `POST /twin/ask` route that read **as the authenticated asker** through `Plane.read`, keep only items the named person owns, and return an evidence packet: cited item ids, the admitting rule per item, a disclosure line, or one refusal that is identical for "nothing shared", "nothing found" and "no such person". The default mode calls no model at all; the asker's own agent writes the prose. An optional responder in the pi package composes prose with pi-ai and must pass a pure citation check in core. Every ask is a read event the owner can see through a new disclosure projection (an ADR, since today a read is visible only to its maker). A2A is a later, optional facade over the same core function, with a signed card served only behind ADR 0042's credentials.

## Landscape A: ingestion (sources, formats, parsers, connectors)

Stars, licence and last push from `gh api repos/<owner>/<repo>` on 2026-12-05; npm versions and dates from `npm view` the same day. Items already in `11-ingestion.md` (pdf.js, mammoth, Docling, Readability, Defuddle, Turndown, whisper.cpp) are not repeated except whisper.cpp, refreshed.

| Name | URL | Licence | Stars, last push | Language | What it gives us | Mode |
|---|---|---|---|---|---|---|
| Claude Code transcripts | code.claude.com/docs/en/claude-directory | n/a (vendor docs) | n/a | JSONL | `projects/<project>/<session>.jsonl`: messages, tool calls, tool results, system prompt; swept after `cleanupPeriodDays` (default 30); plaintext; a credential a tool read lands in it | adapter (reader) |
| Codex threads | github.com/openai/codex (`sdk/typescript/README.md`) | Apache-2.0 | 137,365, 2026-12-05 | JSONL | "Threads are persisted in `~/.codex/sessions`" (SDK README); the rollout file layout is from third-party write-ups only | adapter (reader), layout unverified |
| pi session files | `fixtures/sessions/d1/*.jsonl` in this repo | MIT (pi) | n/a | JSONL | `{"type":"session","version":3,...}` tree of entries with `id` and `parentId`; already read by Distill (card D1, D2) | adapter (reuse) |
| ChatGPT export | help.openai.com/en/articles/7260999 | n/a | n/a | JSON | ZIP with `conversations.json` or numbered conversation files, `index.html` viewer; no self-serve export in Business and Enterprise workspaces; format detail in note `repo-chatgpt-claude-memory-formats` | adapter (reader, versioned, fail closed) |
| Claude export | support.claude.com/en/articles/9450526 | n/a | n/a | JSON | conversations and account data; no uploaded files; Team and Enterprise members need an owner to enable it (search summary of the article) | adapter (reader) |
| ccusage | github.com/ccusage/ccusage | MIT | 19,746, 2026-12-05 | Rust (now) | reads Claude Code JSONL for usage; evidence the format is stable enough for tools | ideas only |
| claude-code-log | github.com/daaain/claude-code-log | MIT | 1,281, 2026-12-05 | Python | transcript JSONL to HTML or Markdown | ideas only |
| chatgpt-exporter | github.com/pionxzh/chatgpt-exporter | MIT | 2,934, 2026-12-04 | TypeScript | browser-side export of conversations | ideas only |
| postal-mime | github.com/postalsys/postal-mime | MIT-0 (LICENSE file read; GitHub says NOASSERTION; npm `postal-mime` 4.2.1, 2026-11-10) | 570, 2026-11-30 | TypeScript | RFC 822 message to headers, addresses, text, HTML, attachments; zero dependencies; Node 20 or newer | depend |
| mailparser | github.com/nodemailer/mailparser | LICENSE file has MIT-0 wording; npm says MIT (3.15.2) | 1,675, 2026-12-02 | TypeScript | streaming parser; README: "in maintenance mode ... consider using PostalMime" | avoid |
| imapflow | github.com/postalsys/imapflow | LICENSE file has MIT-0 wording; npm says MIT (2.12.2) | 588, 2026-12-02 | TypeScript | IMAP client for a live mailbox or an "ask by mail" front door | depend, later |
| nodemailer | github.com/nodemailer/nodemailer | MIT-0 (LICENSE read; npm 10.6.3) | 17,721, 2026-12-03 | TypeScript | SMTP sending for a mail front door | depend, later |
| mbox-reader | npm `mbox-reader` | MIT (npm) | npm 1.2.0, 2024-05-31 | JS | mbox splitting | avoid (stale; an RFC 4155 splitter is a few lines) |
| Gmail Takeout mbox | Takeout (UAlberta guide, TechCrunch report) | n/a | n/a | mbox | one mbox, labels in an `X-Gmail-Labels` header, thread id in `X-GM-THRID` (secondary sources) | adapter (reader) |
| ical.js | github.com/kewisch/ical.js | MPL-2.0 | 1,187, 2026-12-01 | JavaScript | RFC 5545 parser with recurrence; npm 2.2.1 (2025-08-08), no dependencies | depend (MPL-2.0 is depend only, unmodified) |
| node-ical | github.com/jens-maus/node-ical | Apache-2.0 | 175, 2026-12-01 | JavaScript | ICS parsing; depends on `rrule-temporal` and `temporal-polyfill`; 0.27.7 is under two weeks old | alternative |
| Slack export | slack.com/help/articles/220556107 | n/a | n/a | JSON | folder per conversation, one JSON file per day; `channels.json`, `groups.json`, `dms.json`, `mpims.json`, `users.json`; files are links, not included | adapter (reader, no library) |
| slack-export-viewer | github.com/hfaran/slack-export-viewer | MIT | 1,138, 2026-12-02 | Python | export layout in code | ideas only |
| slackdump | github.com/rusq/slackdump | AGPL-3.0 | 2,893, 2026-12-04 | Go | personal Slack archive tool | ideas only (licence) |
| Teams export APIs | learn.microsoft.com/en-us/microsoftteams/export-teams-content | n/a | n/a | Graph JSON | `users/{id}/chats/getAllMessages`, transcripts as VTT; protected APIs, application permissions (`Chat.Read.All`) approved by an administrator | ideas only (not a personal path) |
| Microsoft Graph JS client | github.com/microsoftgraph/msgraph-sdk-javascript | MIT | 835, 2026-12-05 | TypeScript | Graph calls if ever needed | avoid (harness MCP instead) |
| isomorphic-git | github.com/isomorphic-git/isomorphic-git | MIT (LICENSE.md read; GitHub NOASSERTION) | 8,407, 2026-12-04 | JavaScript | pure JS git; ten dependencies; 1.45.1 published 2026-12-04 | avoid (the `git` binary suffices) |
| simple-git | github.com/steveukx/git-js | MIT | 3,860, 2026-11-16 | TypeScript | wrapper over the `git` binary | avoid (one `git log` call needs no wrapper) |
| octokit.js, Linear SDK | github.com/octokit/octokit.js; github.com/linear/linear | MIT, MIT | 7,885, 2026-12-03; 1,697, 2026-12-02 | TypeScript | issue and review history | ideas only (read the person's `gh` or tracker export instead) |
| unified, remark | github.com/unifiedjs/unified; remarkjs/remark | MIT | 5,055, 2026-10-03; 9,053, 2026-09-27 | JavaScript | Markdown AST with positions, for span locators in notes and docs | depend (with AB-ING-2) |
| whisper.cpp | github.com/ggml-org/whisper.cpp | MIT | 55,903, 2026-12-01 | C++ | local speech to text, run by the user; output imported (AB-ING-7) | external tool |
| WhisperX | github.com/m-bain/whisperX | BSD-2-Clause | 26,507, 2026-11-21 | Python | word timestamps and speaker diarisation, which the authorship test needs | external tool, ideas |
| Vosk | github.com/alphacep/vosk-api | Apache-2.0 | 15,310, 2026-12-02 | mixed | offline speech recognition | external tool |
| node-webvtt | npm `node-webvtt` | MIT (npm 2.0.0, 2026-09-07) | not checked | JS | VTT cues with voice tags (`<v Speaker>`) | depend, or a small parser |
| screenpipe | github.com/screenpipe/screenpipe (was mediar-ai) | Screenpipe Commercial License (LICENSE.md read) | 22,656, 2026-12-05 | Rust | continuous local screen and audio recording | not absorbable; out of scope |
| OpenRecall | github.com/openrecall/openrecall | AGPL-3.0 | 2,980, 2025-09-24 | Python | screenshot memory | ideas only; out of scope |
| Airbyte | github.com/airbytehq/airbyte | Elastic License 2.0 (LICENSE read) | 22,479, 2026-12-05 | Python | connector catalogue and incremental sync model | ideas only |
| Nango | github.com/NangoHQ/nango | Elastic License 2.0 (LICENSE read) | 13,386, 2026-12-04 | TypeScript | OAuth and sync for many APIs | ideas only |
| Composio | github.com/ComposioHQ/composio | MIT repo; `@composio/core` ISC | 31,435, 2026-12-05 | TypeScript | tool connectors; README: "Grab a `COMPOSIO_API_KEY` from the dashboard first" | ideas only (hosted) |
| Unstructured | github.com/Unstructured-IO/unstructured | Apache-2.0 | 15,817, 2026-12-05 | Python | partitioning elements | ideas only (as 11) |
| LangChain JS loaders | github.com/langchain-ai/langchainjs | MIT | 18,381, 2026-12-05 | TypeScript | document loaders | ideas only (weight) |
| LlamaIndexTS | github.com/run-llama/LlamaIndexTS | MIT, archived | 3,081, 2026-03-11 | TypeScript | readers | not usable (archived) |
| Reference MCP servers (gdrive, slack, github, git and others) | github.com/modelcontextprotocol/servers-archived | MIT, archived | 304, 2025-05-28 | JavaScript | the old reference connectors, now archived | ideas only |
| GitHub MCP server | github.com/github/github-mcp-server | MIT | 34,988, 2026-12-04 | Go | issues, pull requests, reviews through the harness | harness side |
| Google Workspace MCP | github.com/taylorwilsdon/google_workspace_mcp | MIT | 3,632, 2026-12-03 | Python | Gmail, Calendar, Drive, Docs through the harness | harness side |
| ms-365-mcp-server | github.com/Softeria/ms-365-mcp-server | MIT | 1,191, 2026-12-03 | TypeScript | Microsoft 365 through Graph, through the harness | harness side |
| slack-mcp-server | github.com/korotovsky/slack-mcp-server | MIT | 1,913, 2026-07-16 | Go | Slack history, DMs through the harness | harness side |
| Presidio | github.com/data-privacy-stack/presidio (redirect from microsoft/presidio) | MIT | 12,198, 2026-11-28 | Python | NER plus pattern recognisers; reference for third-party PII | ideas only (as note `repo-presidio`) |
| mem0, LangMem | github.com/mem0ai/mem0; langchain-ai/langmem | Apache-2.0; MIT | 70,077, 2026-12-04; 1,808, 2026-11-16 | Python | extraction prompts that turn turns into facts; silent merge | ideas only |

## Landscape B: interop (protocols, identity, front doors, disclosure)

| Name | URL | Licence (reference SDK) | Stars, last push | Language | What a twin on Engram uses it for | Mode |
|---|---|---|---|---|---|---|
| A2A 1.0.1 | a2a-protocol.org/latest/specification; github.com/a2aproject/A2A | Apache-2.0 (spec repo) | 26,828, 2026-12-04; releases v1.0.0 2026-03-12, v1.0.1 2026-05-28 | spec | agent card (`name`, `description`, `supportedInterfaces`, `provider`, `version`, `capabilities`, `securitySchemes`, `securityRequirements`, `skills`, `signatures`, ...), JWS card signing over RFC 8785 form, extended card when authenticated, `TASK_STATE_AUTH_REQUIRED` | ideas now; facade later |
| `@a2a-js/sdk` 1.3.0 | github.com/a2aproject/a2a-js | Apache-2.0 | 663, 2026-12-04; npm 1.3.0 2026-09-29 | TypeScript | implements spec v1.0.0, opt-in v0.3 compatibility; JSON-RPC, REST, gRPC; one dependency (jose) | depend (facade card only) |
| a2a-python | github.com/a2aproject/a2a-python | Apache-2.0 | 2,271, 2026-12-04 | Python | reference for interop tests | ideas only |
| MCP 2026-07-28 | github.com/modelcontextprotocol/modelcontextprotocol (`docs/specification/2026-07-28/changelog.mdx`) | MIT to Apache-2.0 transition (as 08) | spec revisions 2024-11-05 to 2026-07-28 plus draft | spec | stateless calls; `server/discover` with server identity; Multi Round-Trip Requests replace server-initiated `elicitation/create` and `sampling/createMessage`; Sampling, Roots, Logging deprecated; tasks as an extension | conform (twin_ask is a plain tool) |
| MCP Enterprise-Managed Authorization | github.com/modelcontextprotocol/ext-auth | MIT | 185, 2026-12-04 | MDX | an employee's IdP issues an ID-JAG that the MCP client exchanges for the server's token: the company path for "a colleague's agent asks my twin" | ideas; later conform |
| MCP TS SDK v2 | github.com/modelcontextprotocol/typescript-sdk | Apache-2.0 on npm (`@modelcontextprotocol/server` 2.4.0) | 13,869, 2026-11-30 | TypeScript | already the subject of AB-SUR-2 | as 08 |
| RFC 8693 Token Exchange | rfc-editor.org/rfc/rfc8693 | n/a | January 2020, Standards Track | n/a | `act` (delegation has occurred, nested for chains) and `may_act`; impersonation versus delegation semantics | record `act` beside the event, never widen |
| Identity chaining | datatracker.ietf.org/doc/draft-ietf-oauth-identity-chaining | n/a | revision 17, 2026-07-19; in the RFC Editor queue | n/a | token exchange plus RFC 7523 across trust domains | ideas (cross-company asks) |
| ID-JAG | datatracker.ietf.org/doc/draft-ietf-oauth-identity-assertion-authz-grant | n/a | revision 06, 2026-10-30; OAuth WG document, Standards Track intended | n/a | the grant MCP's enterprise extension uses | ideas |
| WIMSE AIMS | datatracker.ietf.org/doc/draft-ietf-wimse-aims | n/a | revision 01, 2026-11-02; WG document, Informational; replaces draft-klrc-aiagent-auth | n/a | agent identifier, `client_id` for the agent and `sub` for the user, durable tamper-evident audit with agent, delegated subject, resource, action, time | ideas (audit fields match Engram's) |
| AAuth, on-behalf-of, WIMSE agent identity | draft-rosenberg-oauth-aauth-02 (2026-11-01, individual); draft-oauth-ai-agents-on-behalf-of-user-02 (expired, individual); draft-ni-wimse-ai-agent-identity-04 (2026-10-27, individual) | n/a | n/a | n/a | competing proposals; none adopted | ideas only |
| OpenID Foundation, Identity Management for Agentic AI | openid.net/new-whitepaper-tackles-ai-agent-identity-challenges; arXiv 2510.25819 | n/a | 2025-10-07 | n/a | the case against proprietary agent identity; gap for agents acting for teams (search summary) | ideas only |
| AGNTCY (Directory, OASF, Identity) | github.com/agntcy/dir, agntcy/oasf, agntcy/identity | Apache-2.0 | 212, 2026-12-04; 348, 2026-12-02; 111, 2026-10-07 | Go | a distributed agent directory (libp2p DHT, per its blog) and a schema for describing agents | ideas only |
| NANDA index | github.com/projnanda/nanda-index-v2 | Apache-2.0 | 11, 2026-11-18 | HTML | AgentFacts signed agent metadata, MIT Media Lab | ideas only |
| Microsoft Entra Agent ID | learn.microsoft.com/en-us/entra/agent-id/what-is-microsoft-entra-agent-id | proprietary service | page dated 2026-04-14, updated 2026-11-17 | n/a | agent identities from blueprints, with owners and sponsors, sign-in and audit logs; "available for all Microsoft Entra customers", security features need Agent 365 | issuer an ADR 0042 subjects file can map |
| DigitalMe (Microsoft Inside Track) | microsoft.com/insidetrack/blog/meet-digitalme-our-ai-digital-twin-that-works-on-our-behalf | n/a | 2026-06-11 | n/a | an internal employee twin in Teams and Outlook, each message labelled as from the agent, "around 90%" answered satisfactorily (self-reported) | ideas (the closest product) |
| Slack Bolt | github.com/slackapi/bolt-js | MIT | 2,953, 2026-12-04; npm `@slack/bolt` 5.2.0 | TypeScript | Socket Mode: events over a WebSocket, no public URL, needs an `xapp-` token; Socket Mode apps "are not currently allowed in the public Slack Marketplace" | depend, for a local bridge, later |
| Teams SDK (TypeScript) | github.com/microsoft/teams.ts | MIT | 108, 2026-12-04; `@microsoft/teams.apps` 2.2.1 | TypeScript | Teams bot front door; its MCP and A2A packages are deprecated in favour of the official SDKs | ideas only (registration needs unverified) |
| Bot Framework SDK JS | github.com/microsoft/botbuilder-js | MIT, archived | 723, 2026-01-05 | TypeScript | the old Teams bot stack | not usable (archived) |
| EU AI Act Article 50 and the Code of Practice | artificialintelligenceact.eu/article/50; digital-strategy.ec.europa.eu (Code published 2026-06-10) | law; voluntary code | Article 50 applies from 2026-08-02 | n/a | 50(1): tell a person they are interacting with an AI, at the latest at first interaction (50(5)); 50(4) text labelling for matters of public interest, exempt under human editorial control | disclosure line in every answer |
| C2PA unstructured text | c2pa-org/specifications (CC-BY-4.0, 217, 2026-11-27); encypherai/c2pa-text (MIT, 8, 2026-10-01) | spec CC-BY-4.0 | see left | spec | a manifest embedded in text as invisible Unicode variation selectors (search summaries of the spec and implementations) | avoid for chat answers |

## Findings

### F1. The authorship test decides what a colleague can ever be told

The plane already says whose words may be shared: a grant is "its owner's consent to what it says" (reason text of `GRANT_HELD_UNTRUSTED_ID` in `packages/core/src/plane/write.ts`), refused for good on `model`, `compaction` and `external` content, and the trust order is `user, document, import, tool, model, compaction, external` (`TRUST_ORDER`, `packages/core/src/policy/promotion.ts`). Sibling report 01 reaches the same limit from the other side ("Most of what a twin knows cannot be granted at all", G1). Ingestion therefore needs to know, per record and per span, **who wrote it**:

| Span | Example | Kind | Can be granted | Can enter a role scope |
|---|---|---|---|---|
| owner-authored, verbatim | sent mail body, own Slack message, own commit message, own prompt in an agent session, own utterance in a diarised transcript | `import` (written by `import:<owner>`, as `packages/core/src/portable.ts` already does) | yes, after owner acceptance and an explicit grant | through promotion with an independent reviewer (ADR 0026, ADR 0049 decision 2) |
| deterministic statistic over owner-authored records | "authored 41 commits touching `packages/core/src/policy` in 2026" | `tool` | yes | yes, under review |
| third-party authored | received mail, colleagues' messages, others' turns | `external` | never | never (ADR 0004, twin profile) |
| model output (summary, inferred preference, style profile, paraphrase) | "prefers async review", a style card | `model` | never | never |

The open design decision is whether a **verbatim span that a model selected** may be written at `import`. ADR 0004 says a derived item takes the least trusted of its inputs; the content's input is the owner's text, the model contributed only the choice of span. The conservative reading makes it `model`. This report recommends `import` with the selecting model recorded in `provenance.model` and the span's exact source hash, provided a pure check in core verifies that the content equals the source text at the span (so the model cannot have changed a character). That is a decision for an ADR (TW-ING-1), not something a reader may settle.

### F2. Agent sessions are the best first source

Claude Code documents its transcript path, contents and retention: `projects/<project>/<session>.jsonl` with "messages, tool calls, and tool results, plus the system prompt, tool definitions, and parameters", deleted after `cleanupPeriodDays` (default 30, minimum 1), plaintext, and "If a tool reads a `.env` file or a command prints a credential, that value is written to" the transcript (code.claude.com/docs/en/claude-directory, read 2026-12-05). Codex's SDK README says threads persist in `~/.codex/sessions`; the file layout below that is described only by third parties. pi's session format (version 3, entries with `id` and `parentId`) is already read by Distill. What an import from them should keep:

- **Keep:** the person's own prompts (owner-authored, verbatim, `import`), the session id and entry id as the source locator (`provenance.session_entry_id` exists in the schema), timestamps, the project path as a hashed tag, decisions the person stated, corrections they gave the agent.
- **Keep only as `model`:** the agent's replies and anything it summarised.
- **Drop:** tool results and file contents (other people's code, secrets: the docs warn credentials land there), system prompts and tool definitions (vendor text), `CLAUDE.md` contents (already instruction files).
- **Run the content guards** (`packages/core/src/policy/secrets.ts`: gitleaks rules plus the ported personal-data table) on every staged row; a transcript is the most likely place for a secret.
- **Respect retention:** read before the sweep deletes, and record the transcript's hash, since the source will vanish (so `source-changed` cannot re-read it; note that in the source record).

Harness memory files (Claude Code `memory/MEMORY.md`) are already adopted by the files adapter and counted by `engram discover` (card E9.10); they are not this work.

### F3. Mail, calendar and chat: local exports, small parsers, no connector framework

- **Mail.** An mbox is split by RFC 4155 `From ` lines and each message parsed by postal-mime ("Zero dependencies", Node 20 or newer, its README). mailparser's README: "This module is in maintenance mode ... For new projects, please consider using PostalMime". The owner's addresses (a list in the ingest config) decide authorship from `From`; quoted replies inside an owner's mail are third-party text and must be cut (a quote-stripping step on `>` lines and "On ... wrote:" headers, which is heuristic and should be tested on synthetic mail). Gmail Takeout's `X-Gmail-Labels` gives the Sent label as a second signal.
- **Calendar.** ICS via ical.js (MPL-2.0, depend only, unmodified, no dependencies). Keep events the person organised or accepted as commitments with validity windows (`valid_from`, `valid_to`), attendee lists reduced to counts or hashed ids.
- **Slack.** The export is plain JSON (one file per day per conversation, `users.json` for names); no library. Only messages whose `user` is the person's member id are owner-authored. Files are links that die with the workspace, so only text is imported.
- **Teams.** Microsoft's export APIs are protected, need application permissions "Only an administrator can approve", and export per tenant; not a personal, local path. A person reaches Teams through a harness MCP server (Softeria/ms-365-mcp-server, MIT, or Microsoft's catalogue `microsoft/mcp`, MIT), which makes the content `model`-sourced.
- **Git.** `git log --author=<owner> --format=...` and `git show --stat` through the `git` binary, which `engram doctor` already requires for the Letta adapter, give owner-authored commit messages (`import`) and deterministic expertise statistics (`tool`). Authored code is evidence of expertise, not knowledge to quote: store paths, counts and dates, never file contents.
- **Issues and reviews.** The person's own review comments and issue text, from `gh api` output they save to a file, are owner-authored; others' comments are `external`.
- **Meeting transcripts.** VTT from Teams (organiser only) or whisper.cpp or WhisperX run by the user. Only cues whose voice tag or diarised speaker is the person are owner-authored. Recording others needs their consent before any of this; Engram cannot check that, so the ingest command must ask the person to confirm it.

### F4. Pull from the harness's MCP servers, but know what that buys

Airbyte and Nango are Elastic License 2.0 (both LICENSE files read), Composio's README requires a hosted API key, LlamaIndexTS is archived and the old reference MCP servers for Slack, Google Drive and GitHub sit in an archived repository. The person's harness already holds maintained MCP servers for GitHub (MIT, 34,988 stars), Google Workspace (MIT) and Microsoft 365 (MIT) under the person's own OAuth consent. Owning connectors would put credentials and sync state into Engram, which is local-first and has no secret store beyond `secrets/` for its own keys (ADR 0062 decision 8). So: Engram exposes `memory_ingest` (MCP) and the person's agent fetches and hands records over. The honest consequence: the MCP surface writes with source `model` (ADR 0027 decision 5, ADR 0060 decision 4's content actor), so harness-pulled content is private to the owner. The grantable lane needs the person to run `engram ingest` on an export file. Saying that plainly is better than pretending a model-relayed mail is the person's own statement.

### F5. Extraction is a Distill-shaped job, and it lives where Engram's model calls already live

Turning traces into candidate memories (facts, preferences, expertise, commitments, style samples) is a model call. Rule 4 keeps it out of core; rules 6 and 7 require a seed and a cache key. Engram already has the pattern: card D2 induces procedures from pi sessions in `packages/runner` with `packages/model` (cached, seeded, cassettes), and writes each candidate through the plane. Extraction should be the same kind of job, with a typed output per candidate: `{type, content, spans: [{source_hash, start, end, quote}], author_check, confidence}`. Core gets only pure functions: the span check (content equals the quoted source text), the authorship check (the span lies inside an owner-authored record), and the dedup key (the strict content hash and the near-duplicate lint, `packages/core/src/lint/near-duplicate.ts`). Supersession of a preference follows the keyed rule note `02-litreview.md` a5 describes, through `engram supersede` (card L6). A span locator on `Provenance` (AB-ING-1 in 11, a schema PR) is still missing; until it lands, the span can ride in `provenance.ref` as `src:<sha256>#<start>-<end>`, which the schema accepts as a non-empty string.

One limit to state: `packages/cli` imports no pi package (AGENTS.md), and `packages/model` reaches pi-ai, so a product `engram ingest extract` command cannot simply call a model from the CLI. Either the extraction runs as a runner config (as D2 does), or inside the person's pi session (the pi package), or the rule is revisited by ADR. This report recommends the runner first.

### F6. Third parties' personal data: kind first, patterns second, names last

The order of defences: (1) the authorship test keeps third-party text at `external`, so it can never be granted or promoted; (2) the content guards already detect email, phone, payment card, IBAN, US SSN and ITIN, UK National Insurance and Spanish DNI with validators, tiered block or review (`packages/core/src/policy/secrets.ts`, ported from caura at a pinned commit); (3) inside owner-authored spans, third-party email addresses and phone numbers are replaced by stable pseudonyms before staging (a reader-side redactor using the same rule table, so the guard and the redactor cannot disagree); (4) names need NER, which is a model (note `repo-presidio`: "Regex PII has low recall on names and addresses; claim only the pattern classes"), so name redaction is an extraction-time step with the injected model, recorded, and never claimed as complete. Consent opt-outs (ADR 0052) apply at the gate to every staged row as to any write. The literature the sibling report collected says leakage happens at answer time as much as at ingest (`2511.14937-cimemories`, `2607.05318-pisas`, `2610.34640-inferpriv`), which is why the answer surface below reads as the asker.

### F7. MCP in December 2026: a twin needs only plain tools

The 2026-07-28 changelog removes sessions and the initialize handshake, adds `server/discover` ("servers MUST implement this RPC to advertise their supported protocol versions, capabilities, and identity"), replaces server-initiated `elicitation/create` and `sampling/createMessage` with Multi Round-Trip Requests (`resultType: "input_required"`), moves tasks to the extension `io.modelcontextprotocol/tasks`, and deprecates Roots, Sampling and Logging ("integrate directly with LLM provider APIs instead of Sampling"). Consequences: a `twin_ask` tool must not rely on Sampling to borrow the asker's model, so the default evidence mode (no model on Engram's side) is also the protocol-safe one. MRTR is the right way for the tool to ask the asker to narrow a question ("which project?"), never the owner, who is not on the call. The Enterprise-Managed Authorization extension lets a company IdP issue the asker's access to the twin's server through an ID-JAG; ADR 0042's subjects file already maps `(iss, sub)` to an actor, so an Entra or Okta issuer fits without code beyond configuration.

### F8. A2A: a card is a claim, not authority

A2A 1.0's card lists `securitySchemes` (API key, HTTP auth, OAuth2 with authorization code, client credentials and device code, OpenID Connect, mutual TLS) and `securityRequirements`, per-skill `securityRequirements`, and optional `signatures`: JWS with `alg` and `kid` in the protected header, `jku` optional, over the RFC 8785 canonical card without default-valued fields and without `signatures` (section 8.4). The spec leaves end-user identity to the transport ("identity is handled at the protocol layer"). A 2026 measurement (arXiv 2611.18887) collected 310 deployed cards from 36.1 million probed domains and shows that card text steers agent selection; signatures prove origin, not truth. For a twin: an A2A facade would publish one skill ("ask <person>'s twin"), say in the card that answers are limited to what the person shared with the caller, serve the extended card only to authenticated callers, and sign the card with the operator's Ed25519 key (the same key family as the erasure receipt and audit report). Nothing on the card widens a grant (ADR 0042 decision 3). Recommendation: not before `twin_ask` exists on MCP and HTTP and has a disclosure log; A2A then is a thin adapter package over the same core call.

### F9. Identity of the asker and of the twin

- **The asker.** On a shared server the asker is authenticated by ADR 0042 (hashed API key or JWT mapped by `(iss, sub)`). `twin_ask` must refuse a self-asserted actor under `--insecure-loopback`, as the replay tools do (ADR 0060 decision 15). When the asker's agent acts for the asker, the token's `sub` is the colleague and RFC 8693's `act` claim names the agent; ADR 0042 reads only `iss`, `sub`, `aud`, `exp`, `nbf`, `iat`, so recording `act` in `event_attestations` is a small amendment (TW-ASK-5) that never widens anything. The WIMSE AIMS draft's minimum audit fields (agent identifier, delegated subject, resource, action, timestamp) map onto the event plus its attestation row.
- **The twin.** Its principal is `agent:twin/<person>` reading nothing itself: `twin_ask` reads as the asker, so the twin needs no memberships of its own. That is the strongest privacy property available and needs no core change (01's G1 says the same).
- **Front doors.** Slack Socket Mode suits local-first (outbound WebSocket, no public URL, `xapp-` token), but such apps cannot be listed in the public Marketplace. A Slack or mail bridge holds one credential and names the asker from the platform's user id, so it is a delegating principal: its mapping table (Slack user id to actor) must be the operator's, like ADR 0042's subjects file, and recorded per event (method `bridge:slack`). Email `From` is not authentication; an "ask by mail" door is not recommended. Teams' bot stack (Bot Framework JS archived 2026-01-05; the Teams SDK's MCP and A2A packages deprecated) is a later question.

### F10. Disclosure: a plain line, a structured flag, no invisible marks

Article 50(1) requires that people know they are interacting with an AI, at the latest at the first interaction (50(5)); it applies from 2 August 2026. Article 50(2) machine-readable marking binds providers of generative systems; law-firm summaries say the Digital Omnibus (political agreement 2026-05-07) gave systems already on the market until 2 December 2026 (not verified against the Official Journal). An Engram twin answer is the asker's tool output, not a published text, so 50(4) is unlikely to apply, but the twin's whole point is speaking for a person, so the label is the product's honesty, not only compliance. Proposal: every answer carries a human line ("Answer from <person>'s twin, an AI agent, using N items <person> shared with you. <person> has not reviewed it.") and a structured field (`disclosure: {ai_generated, on_behalf_of, owner_reviewed, read_id}`). C2PA's text embedding hides a manifest in Unicode variation selectors; those are default-ignorable code points, which Engram's strict content hash strips (`packages/core/src/content-hash.ts` names variation selectors among them), so a manifest would vanish from every hash Engram computes, and an invisible payload in an answer is the obfuscation shape the injection screen exists to catch (its list covers tag characters and other invisible formatting, not variation selectors as such). It is the wrong tool for chat answers.

## Proposed design

### 1. The ingestion pipeline

```
export file / harness MCP fetch
        |
  packages/ingest  (no policy, no model; readers, authorship, redactor, source cache)
        |  records {source, record_id, author, owner_authored, ts, text, sha256, locator}
  engram ingest scan    (counts only, like engram discover; nothing written)
  engram ingest stage   (owner-authored spans as import candidates; others as external candidates
        |                or not at all; each a POST /api/v1/items by import:<owner>)
  runner extraction job (optional; ModelCall injected via packages/model; seeded, cached;
        |                candidates typed; verbatim spans checked by core; paraphrases are model)
  plane: write gate (guards, consent, injection screen) -> candidate
        |
  owner review (approval queue, ADR 0053; owner accepts in own person scope, ADR 0049)
        |
  owner grants (only non-model, non-external items; class and expiry required, ADR 0021 D4)
```

Modules and where they land:

| Module | Lands in | Depends on | Notes |
|---|---|---|---|
| `Reader` interface and readers: `claude-code`, `codex`, `pi`, `chatgpt-export`, `claude-export`, `mbox`, `eml`, `ics`, `slack-export`, `git`, `vtt` | new `packages/ingest/src/readers/` | postal-mime (MIT-0), ical.js (MPL-2.0), node-webvtt or a small parser; nothing else | each reader versioned, fails closed on an unknown shape, synthetic fixtures only (rule 12) |
| Authorship classifier | `packages/ingest/src/author.ts` | owner identity config (addresses, Slack member id, git emails, speaker label) | pure; quote stripping for mail |
| Redactor for third-party identifiers inside owner-authored spans | `packages/ingest/src/redact.ts` | core's guard rule table (exported, not copied) | pseudonyms stable per ingest batch |
| Source cache | `.engram/ingest/<sha256>` under the workspace | node:crypto | raw records stay on the person's machine; items reference them by hash |
| Pure checks: span equals source text, span inside an owner-authored record, dedup key | `packages/core/src/ingest.ts` | nothing | rule 1: the only logic that decides anything lives here |
| CLI | `packages/cli/src/ingest.ts`, registry entries | packages/ingest, the generated client | `scan` and `stage`; prints the plan and counts; `--confirm-consent` for transcripts |
| MCP | an extra tool `memory_ingest` (ADR 0060 decision 12, `extraTools`) | the CLI's run | content actor, source `model`, so private |
| Extraction | `packages/runner` config and `research/configs/tw-extract-fixture.json` | packages/model | as card D2; product entry point decided by ADR |

Libraries to depend on: postal-mime, ical.js, and (with AB-ING-2) unified and remark. To avoid: mailparser (maintenance mode), isomorphic-git and simple-git (the `git` binary suffices), Microsoft Graph SDK (harness side), Airbyte, Nango, Composio (licence or hosted), LangChain and LlamaIndex loaders (weight, archived), screenpipe and OpenRecall (licence and scope).

### 2. The "ask the twin" surface

**Core (pure, no model):** `twinEvidence(plane, asker, person, question, {at})`:
1. `Plane.read(asker, {text: question, at})`: the read filter applies the asker's memberships and the person's grants; one read event is appended as today (AGENTS.md rule 3).
2. Keep only items whose `owner` is `person` (person scope through grants, and role or team items the person owns that the asker may read by membership). This narrows the result; it never adds.
3. Return `{read_id, items: [{id, scope, class, kind, valid_from, valid_to, admitted_by: "grant" | "membership", rule}], disclosure, refusal?}`.
4. If no item survives, return one refusal string that is identical whether the person exists, shared nothing, or shared nothing relevant (ADR 0047's "unknown alike" rule applied to persons).

**Surfaces:**
- `POST /api/v1/twin/ask` in `packages/server/src/routes.ts` (then `make api`), refused with 403 `unverified_actor` under the waiver.
- MCP tool `twin_ask` on the agent profile (annotations: read only, not destructive), structured content with item ids and the disclosure, text content as the memory tag (`packages/tag`), so the asker's model sees the same escaped form every surface shows.
- CLI `engram twin ask <person> <question>` as one call of the generated client.

**Answer mode (optional):** a pi package command and extension tool (the twin responder) running in the person's own pi, with pi-ai's model: it calls `twin_ask` evidence as the asker, writes prose, and must pass `checkCitations(answer, evidence)` in core (every cited id is in the evidence; an answer with no citation becomes the refusal). The answer is recorded as one episodic `model` item in the person's own scope (question, asker id, read id, cited ids, answer text), which the person reviews; it is never grantable, by kind.

**Owner review of what was disclosed:** a projection over read events whose returned items the person owns and whose actor is someone else (`packages/core/src/plane/disclosures.ts`, in the pattern of `approvals.ts` and `findings.ts`), a route and an inspector lane. Today a read event is shown only to its maker (`packages/core/src/visible.ts`), so this needs an ADR (01's G2 reaches the same point).

**A2A:** later, as `packages/a2a` over `twinEvidence`, card signed and served behind ADR 0042 credentials.

## PR plans

### TW-ING-1: ADR, twin ingestion trust: the authorship test and staged candidates
- goal: decide (a) the four-row authorship table of F1, (b) whether a model-selected verbatim owner span may be `import` given a core span check, (c) that harness-relayed content is `model`, (d) that ingestion writes candidates only, through the gate, by `import:<owner>`, (e) the source cache and its retention, (f) consent confirmation for recordings of others.
- absorbs: ideas from ADR 0004, 0021, 0049, 0052; F2 and F3 source facts.
- files: `docs/decisions/00NN-twin-ingestion-trust.md`, `docs/decisions/README.md`, `docs/log/`.
- effort: S
- depends on: none.
- value: product, the twin's knowledge becomes shareable by design rather than never; thesis, a stated rule the invariants can check (no `import` item whose content is not a source span of an owner-authored record).
- risks: (b) bends ADR 0004's "least trusted input" reading; if the lead says no, extracted spans stay `model` and only `engram ingest stage` without a model produces shareable rows.
- acceptance: `make lint-docs`.

### TW-ING-2: `packages/ingest` with session readers and `engram ingest scan | stage`
- goal: the package, the `Reader` interface, readers for Claude Code transcripts, Codex threads, pi sessions, the ChatGPT export and the Claude export; `scan` prints counts per source and kind; `stage` writes owner-authored prompts as `import` candidates and nothing else, guards and consent applying at the gate.
- absorbs: formats only (Anthropic's documented transcript fields; the existing pi fixtures; note `repo-chatgpt-claude-memory-formats`).
- files: `packages/ingest/` (new), `packages/cli/src/ingest.ts`, `packages/cli/src/registry.ts`, `pnpm-workspace.yaml`, AGENTS.md layout and command list, `fixtures/ingest/` (synthetic), `packages/core/src/ingest.ts` (span and authorship checks).
- effort: M
- depends on: TW-ING-1.
- value: product, the twin's first real material from the person's own work; thesis, a provenance-complete import path (every row names its source hash and locator).
- risks: vendor formats change (fail closed and say so); transcripts hold secrets (guards must run; the test plants a synthetic key); Codex layout unverified.
- acceptance: `make test-one T=packages/ingest/test/sessions.test.ts` (synthetic transcripts: own prompts staged as `import` candidates, agent replies and tool results not staged, a planted key held by the guard, an unknown format refused).

### TW-ING-3: Mail, calendar and Slack export readers with third-party redaction
- goal: mbox and EML through postal-mime, ICS through ical.js, Slack export JSON; quote stripping; pseudonyms for third-party identifiers inside owner spans; received mail and others' messages staged as `external` only when the person asks (`--include-received`), default off.
- absorbs: postal-mime 4.2.1 (MIT-0, depend), ical.js 2.2.1 (MPL-2.0, depend only), the guard table from `secrets.ts` (reuse, not copy).
- files: `packages/ingest/src/readers/{mbox,eml,ics,slack}.ts`, `packages/ingest/src/redact.ts`, `docs/deps.md` (two rows; MIT-0 named, since the convention's list does not spell it out), `fixtures/ingest/mail/`.
- effort: M
- depends on: TW-ING-2.
- value: product, the bulk of an employee's written knowledge; thesis, a measured third-party exposure count (third-party identifiers seen versus reaching a grantable item: expected zero).
- risks: quote stripping is heuristic; MIT-0 needs the lead's nod as a licence not named in `docs/conventions/absorption.md`; mailboxes are large (stream, never load whole).
- acceptance: `make test-one T=packages/ingest/test/mail.test.ts` (a synthetic thread: the owner's paragraph staged, the quoted reply not, a third-party address pseudonymised, an attendee list reduced).

### TW-ING-4: Git and review history as expertise evidence
- goal: `git log` and `git show --stat` through the `git` binary for the owner's emails; commit messages as `import` candidates; deterministic per-path and per-period statistics as `tool` candidates; review comments from a saved `gh api` JSON file.
- absorbs: nothing (git CLI output format).
- files: `packages/ingest/src/readers/{git,gh-reviews}.ts`, fixtures as a scratch repository built in the test.
- effort: S to M
- depends on: TW-ING-2.
- value: product, "who knows X" answers grounded in authored work, shareable as `tool`; thesis, an expertise signal with no model in the loop.
- risks: author identity by email is spoofable in git; commits co-authored or squashed; never store file contents.
- acceptance: `make test-one T=packages/ingest/test/git.test.ts`.

### TW-ING-5: Extraction as a runner job with typed candidates
- goal: a runner config that reads staged records, calls the injected model (seeded, cached) for typed candidates (fact, preference, expertise, commitment, style sample) each with spans, verifies spans in core, writes verbatim owner spans at the kind TW-ING-1 decided and paraphrases at `model`, deduplicates by the strict hash and the near-duplicate lint, and proposes supersessions for keyed preferences.
- absorbs: card D2's induction pattern; extraction prompt ideas from mem0 and LangMem (ideas only, Python).
- files: `packages/runner/src/extract.ts`, `research/configs/tw-extract-fixture.json`, `fixtures/cassettes/tw-extract-fixture/`, `packages/core/src/ingest.ts` (checks).
- effort: L
- depends on: TW-ING-1, TW-ING-2; AB-ING-1 (span locator) preferred.
- value: product, a usable profile without hand curation; thesis, extraction precision measurable against synthetic ground truth with zero new calls on replay.
- risks: a new induction-like method touches the pre-registration rule only if it becomes a measured arm; keep it an engineering check until registered.
- acceptance: `make run CONFIG=research/configs/tw-extract-fixture.json` replayed with zero new calls; a test that a model-altered quote is refused by the span check.

### TW-ING-6: Batch review of an ingest
- goal: an ingest batch is a filter on the approval queue (ADR 0053): accept or reject by batch, by source and by type, owner acceptance per ADR 0049, each act one event.
- absorbs: nothing new.
- files: `packages/core/src/plane/approvals.ts` (a batch filter on the projection), `packages/server/src/routes.ts`, `packages/ui` (a batch view), `packages/mcp` (tool through `ROUTE_TOOLS`).
- effort: M
- depends on: TW-ING-2.
- value: product, hundreds of candidates become reviewable in minutes; thesis, review cost per accepted item.
- risks: bulk acceptance invites rubber-stamping; show counts by kind and guard hold before the accept.
- acceptance: `make test-one T=packages/core/test/unit/plane/approvals-batch.test.ts`.

### TW-ASK-1: `twin_ask` evidence mode (core, route, MCP tool, CLI)
- goal: as in the design: read as the authenticated asker, keep the person's items, cite, disclose, refuse alike; no model.
- absorbs: A2A and MCP as constraints only; GateMem-style hidden versus unknown cases from sibling card TW-LR-7.
- files: `packages/core/src/plane/twin.ts`, `packages/core/src/index.ts`, `packages/server/src/routes.ts` and `make api` output, `packages/mcp/src/agent/tools.ts`, `packages/cli/src/registry.ts`, an ADR (the refusal rule for persons and the waiver refusal).
- effort: M
- depends on: none (ADR 0042 merged).
- value: product, the twin's front door; thesis, a measurable claim: an asker's evidence equals the set its grants admit, never more (an invariant over random grants).
- risks: inference from absence (the refusal must be identical in content and timing class); a grant to an agent pattern admits the asker's agents too, which is intended but must be documented.
- acceptance: `make test-one T=packages/core/test/unit/plane/twin.test.ts` (grantee sees cited items; non-grantee, unknown person and empty person get byte-identical refusals; waiver actor refused) and `make test-invariants` with the subset property.

### TW-ASK-2: Owner disclosure log
- goal: the person sees every read by someone else that returned their items: who (actor and attestation method), when, which items, through which grant.
- absorbs: nothing.
- files: `packages/core/src/plane/disclosures.ts`, `packages/core/src/visible.ts`, `packages/server/src/routes.ts`, `packages/view`, `packages/ui`, an ADR amending ADR 0034 decision 9 and ADR 0047 D5 disclosure.
- effort: M
- depends on: TW-ASK-1 (not strictly).
- value: product, G2 of 01 closed; thesis, an auditable "what my twin told whom" for the Twin claims.
- risks: the asker's query text is in the read event's reason only partly; revealing the asker's question to the owner is itself a disclosure the ADR must decide.
- acceptance: `make test-one T=packages/core/test/unit/plane/disclosures.test.ts`.

### TW-ASK-3: Twin responder (answer mode) in the pi package
- goal: a prompt template and extension tool that compose prose from `twin_ask` evidence with the session's model, pass `checkCitations` in core, attach the disclosure, and record the answer as a `model` item in the person's own scope.
- absorbs: DigitalMe's labelling practice (ideas); Article 50(1).
- files: `packages/pi-package/prompts/twin-answer.md`, `packages/pi-extension/src/tools.ts`, `packages/core/src/twin-citations.ts`.
- effort: M
- depends on: TW-ASK-1.
- value: product, a twin that talks; thesis, citation faithfulness measurable on a scripted model.
- risks: prose can leak beyond citations by inference (`2610.34640-inferpriv`); keep evidence mode the default.
- acceptance: `make test-one T=packages/pi-extension/test/twin-answer.test.ts` with a scripted model (an uncited sentence turns the answer into the refusal).

### TW-ASK-4: A2A facade (later, optional)
- goal: `packages/a2a` serving a signed agent card (one skill, security schemes from ADR 0042's configuration, extended card for authenticated callers) and mapping `SendMessage` to `twinEvidence`.
- absorbs: `@a2a-js/sdk` 1.3.0 (Apache-2.0, depend).
- files: `packages/a2a/` (new), `docs/deps.md`, AGENTS.md layout, an ADR.
- effort: M
- depends on: TW-ASK-1, TW-ASK-2.
- value: product, reachable from non-MCP agent platforms; thesis, none.
- risks: card text is an attack surface on selectors (2611.18887); scope creep without a hypothesis.
- acceptance: `make test-one T=packages/a2a/test/card.test.ts` (signature verifies over the RFC 8785 form; an unauthenticated caller gets no extended card).

### TW-ASK-5: Record the delegation chain of a token
- goal: amend ADR 0042 so a JWT's `act` claim (RFC 8693), when present, is stored in the attestation row; it never changes the actor, level, memberships or source.
- absorbs: RFC 8693 section 4.1.
- files: `packages/server/src/auth.ts`, `attest.ts`, migration if a column is added, the ADR amendment.
- effort: S
- depends on: none.
- value: product, the owner sees "Sam's agent, for Sam"; thesis, matches WIMSE AIMS audit fields.
- risks: a new column is a migration; keep the event schema untouched (ADR 0042 decision 8).
- acceptance: `make test-one T=packages/server/test/auth.test.ts` with an `act`-bearing token.

## Recommended order

1. **TW-ASK-1** (evidence mode). No model, no schema change, uses only what ADR 0042 and `Plane.read` already give, and it is the feature the lead named. Its ADR settles the person-refusal rule.
2. **TW-ING-1 then TW-ING-2.** The authorship ADR is cheap and decides whether ingestion can ever feed `twin_ask`; agent sessions are the safest first source and already on disk. Note that the backlog parks ingestion until after Gate D (01, G5); this order assumes the lead lifts that for the twin.
3. **TW-ASK-2** (disclosure log), so the first real asks are reviewable by the owner before mail ingestion (TW-ING-3) multiplies what can be asked about.

## Unverified

- Codex's session file layout below `~/.codex/sessions` (only third-party write-ups); the Claude data export's file names (search summaries of the help article, not the page).
- Gmail Takeout's header names (`X-Gmail-Labels`, `X-GM-THRID`) come from TechCrunch, a university guide and forum posts, not Google's own page.
- Whether a Teams bot needs a public messaging endpoint and an Azure Bot registration (the Teams SDK page did not say); whether Slack ships an official MCP server (my search budget ran out before I could check).
- The Digital Omnibus adoption details (Regulation number, Official Journal date, the 2 December 2026 grace end) are from law-firm summaries only.
- C2PA unstructured-text details come from search summaries of crate and package documentation, not the specification text. That Engram's hash strips variation selectors is stated in `packages/core/src/content-hash.ts` but was not tested on a C2PA-wrapped string.
- The OpenID Foundation whitepaper and AGNTCY directory claims rest on announcements and search summaries; the NANDA repository has 11 stars and its maturity is unclear.
- That node-webvtt preserves voice tags was not checked.
- Whether `packages/cli` may depend on `packages/model` (and so on pi-ai transitively) is a reading of AGENTS.md, not a ruling.

## Verification (2026-12-05)

Checked:
- `gh api repos/<owner>/<repo>` for every GitHub row in both tables (licence SPDX id, stars, last push, archived flag, language). Redirects noted: `microsoft/presidio` answers as `data-privacy-stack/presidio`, `mediar-ai/screenpipe` as `screenpipe/screenpipe`, `ryoppippi/ccusage` as `ccusage/ccusage`. Archived: LlamaIndexTS, botbuilder-js, servers-archived, open-agent-platform (not tabled).
- LICENSE files read through `gh api repos/<r>/license` for every NOASSERTION repository: postal-mime, imapflow, mailparser and nodemailer carry MIT-0 wording (no notice condition) while npm says MIT for mailparser and imapflow; isomorphic-git is MIT; Airbyte and Nango are Elastic License 2.0; screenpipe is a commercial licence.
- `npm view` for versions, licences and release dates (postal-mime 4.2.1 on 2026-11-10; ical.js 2.2.1 on 2025-08-08; node-ical 0.27.7 on 2026-11-27; isomorphic-git 1.45.1 on 2026-12-04; simple-git 4.1.0 on 2026-11-16; `@a2a-js/sdk` 1.3.0 on 2026-09-29 depending only on jose; `@slack/bolt` 5.2.0; `@microsoft/teams.apps` 2.2.1; jose 6.2.19).
- Primary pages read with WebFetch: the A2A specification (latest is 1.0.0 per the page, GitHub release v1.0.1 on 2026-05-28; card fields, signing section 8.4, section 7.6, OAuth flows); the MCP 2026-07-28 changelog and the Enterprise-Managed Authorization extension page (through `gh api`); RFC 8693; datatracker pages for ID-JAG (06, 2026-10-30), identity chaining (17, RFC Editor queue), WIMSE AIMS (01, 2026-11-02), the on-behalf-of draft (expired), draft-ni-wimse-ai-agent-identity (04), AAuth (02); Microsoft Entra Agent ID overview; the DigitalMe post; the Commission's Code of Practice news page; Article 50 on artificialintelligenceact.eu; Slack's Socket Mode and export pages; Microsoft's Teams export API page; Claude Code's `.claude` directory page; arXiv abstracts 2611.18887 and 2511.05359.
- Repository facts: `GRANT_HELD_UNTRUSTED_ID` and `UNTRUSTED_KINDS` in `packages/core/src/plane/write.ts`; `TRUST_ORDER` in `packages/core/src/policy/promotion.ts`; the import actor in `packages/core/src/portable.ts`; the guard table's provenance in `packages/core/src/policy/secrets.ts`; `ReadQuery` in `packages/core/src/plane.ts` has no scope filter (so the person filter narrows after the read); `ProvenanceKind` lists seven kinds; no span field in `schema.ts` yet; pi session fixtures are version 3; ADRs 0042, 0049, 0060, 0061, 0062 read for the decisions cited.
- Overlap with sibling reports 01 and 02 and with notes written the same day (`2605.19838-twin-agents-trust`, `2511.14937-cimemories`, `2607.05318-pisas`, `2610.34640-inferpriv`, `2608.17148-authorization-before-context`) was checked; this report cites rather than repeats them.

Not checked: any library was installed or run; no export from a real account was opened (rule 12); figures inside arXiv papers beyond their abstract pages.
