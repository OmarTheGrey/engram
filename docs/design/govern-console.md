# The Govern console

The browser application `engram serve` serves at `/`: Engram Govern's pages, the inspector's and card GV24's own, inside one shell. This page holds its design system, what each page shows and from where, and the gap matrix: everything Govern does or oversees, the route or tool that serves it, and the console page that shows it or the card that will. The terminal interface's design is [tui.md](tui.md); the pictures are in [console/](console/index.md), written by `make console-screens`.

## What the console is of

Engram Govern, and nothing else (docs/log/2026-12-26-gv24-decision-govern-only.md). A page, a link, a heading, an intro or an empty state names no other product, and `test/e2e/govern-only.e2e.test.ts` walks every page, the menu and the palette of the shipped build to hold that; a person's own memories and a policy's name may say anything. The code of the products that are frozen is kept and tested on a build of its own, which nothing serves ([frozen-products.md](frozen-products.md)). A request of theirs that waits in the approval queue is listed there with the rest, so none is hidden, and says that it is decided with the command line.

## What the console may do

- Every figure is a route's answer to the viewer, or a count of the events the viewer may see. No page runs a guard to time it; the latency page reads what the server recorded.
- The console decides no policy (AGENTS.md rule 1). An act is one call of a route the plane decides, and a page offers it only where a route already takes it.
- A figure that counts other actors' acts is either a count of the viewer's own timeline, which holds only events the viewer may see, or the operator's, which the server refuses to a viewer the operator did not name (`--stats-reader`) and to everyone under `responses.noninterference` (card GV31). The page then says it is not shown or not answered. It never shows a zero in its place. The withheld-recall counts go in steps of five, and one act can still move a count across a step. A reader can arrange that crossing: with enough guards of its own it brings a purpose's count to the edge of a step, which tells it the exact count, and the next act of anyone then shows. So whoever the operator names is trusted as a reader of the decision export is.
- View as speaks of an actor as the viewer described it. The server checks no description, so the page never says what a named person would be given.
- The chain page says that the links are consistent, never that the log verifies: it cannot see a tail that was cut off, and checks no signature. It names what `engram log verify` needs to say OK. It shows the events first, then how far the check is, and at the end as of which event it stands: the server reads the log page after page while others write, so an entry changed after its page was read is not seen there, where a signed report checks every entry in one go (card GV59d4).
- Arriving at a page records nothing, but for the Workspace and an item's page, which read as the viewer. View as records the viewer's own read, which its page says. An address no page takes shows no page and reads nothing.

## Design system

The tokens are data, `packages/view/src/tokens.ts`; `packages/ui/src/style.css` declares the same values as custom properties, and a test holds the two together. Another test checks every text pair of both themes for WCAG 2.2 AA (4.5:1), and the focus ring for 3:1.

| Part | Choice |
|---|---|
| Typefaces | One pair, the platform's own: `system-ui` for words, `ui-monospace` for ids, rules, times and figures in columns. Nothing is loaded |
| Type scale | 11, 12, 13, 15, 18, 24 px; body text is 13, a page's title 18 |
| Spacing | 4, 8, 12, 16, 24, 32, 48 px |
| Colour | Neutral greys, one accent (indigo) for links, selection and plain bars, and four meanings: allow, deny, ask, warn. A colour is never the only sign: the word stands beside it |
| Themes | Light and dark, from the system's setting |
| Motion | An 80 ms background fade on hover, only where the system does not ask for less motion |

Rules every page keeps (the inspector's earlier ones since GV24's polish; `test/e2e/govern-polish.e2e.test.ts` holds the shared parts alike across the pages):

- A page is one sheet divided by rules, not a wall of cards, and never a card in a card. A section is a rule, a heading and one line that says what it holds, then its content. Figures sit in one ruled strip at the top.
- Headings have one scale: a page's title at 18 px, a section at 15, a thing in it at 13, a label over a part of it at 12.
- A page's intro is at most two short lines in the reader's words. What is counted, what is not and how it is decided are in a disclosure at the page's foot, whole.
- A figure is plain. Its line takes a colour only when someone should act on it, or when a stated check passed.
- A state (a decision, an outcome, a request's state, a severity, a verdict) is one small label: its word in its colour on its tint (`State`, `packages/ui/src/console/parts.tsx`). Whose act it was is a word after a small mark, since the mark tells a verified act from an unverified one. A chart mark and a row use the same four outcomes: allowed, held, asked, denied. A write that opened a request for review is held everywhere, never allowed.
- A time is written as a person writes it on every page, the earlier ones too, in UTC to the minute, and says UTC beside it or in its column's head. The exact value is in the element's `datetime` and its title, shown on hover and when the row, button or link that holds it has the focus. An end (until, expires, to) is always the full time, since a day alone reads as good through that day; a start may be a day. A reason the log recorded stays as recorded when a longer message quotes it. One component draws them all (`packages/ui/src/console/Time.tsx`), and no page holds a raw ISO time but in a recorded reason, or where a field says how to type one (`test/e2e/times.e2e.test.ts`).
- A column's head, a filter's label and a field's name start with a capital.
- An id is its first eight characters and its last twelve on one line, whole on hover, on focus, in the page's text and by a copy button (`packages/ui/src/console/Id.tsx`); where it is the subject, as on an item's page, it is written out. Monospace is for ids, rules and hashes alone: a count is in the interface's face with figures of one width, and an actor or a scope is a name.
- A task has one filled button; a second act is a plain one, a destructive one is in the deny colour, and a control of the page itself (Refresh, a copy, Whole reason) is quiet. A disabled button keeps its contrast. A select is the browser's own with the console's arrow, and every control is 32 px high.
- An act that needs a reason takes it before it is made: Reject without one goes to the field, says so and calls nothing.
- One name a page: the menu, the breadcrumb and the page's one `h1` say the same.
- A reason the log recorded is drawn as recorded, everywhere. Only a server's own refusals and notes are put in plain words.
- No page names a card or a decision record in words of its own. Routes are named in a details block at the page's foot.
- A chart's axis over a count has whole numbers only, and reaches every limit it marks. The names beside its bars are read whole.
- A chart has units on both axes, labels its marks directly, carries a text summary for a screen reader and a tooltip on each mark. Charts are hand-built SVG (`packages/ui/src/console/charts.tsx`); no chart library is used.
- A long reason of an allowed read shows its first line and opens to the log's exact text; a refusal's is never folded. A graph is drawn to its frame while its words can be read, and otherwise opens at the item it is about, with the same graph as a list under it.
- Every table is one treatment: a quiet head on the surface colour, rows of one padding, a ruled frame. A table is dense, sorts by any column (`aria-sort` says which), filters when it has more than eight rows, and is walked by the arrow keys, Home, End and Enter; its rows are one stop of the Tab key. One of more than a hundred rows draws those in view alone. The event tables ask for 200 events at a time, newest first, and for more as they come into view; time order and the filters are the server's, and another column's order loads the rest first. Prose in a cell is read in full; where the frame is narrow a row becomes a few lines.
- Each panel is loading, here, or not here for one of six reasons told apart: the server needs a key, the viewer may not see it, this server does not answer it, the request was wrong as written, the server is down, or it failed. A page never says that it failed and that it is loading at once, and Refresh clears a failure. Each says what to do next.
- Every page has a title of its own, the time the server last answered it, and a Refresh that keeps what was typed. An answer that comes late never replaces a newer one, and nothing of one viewer stands under another.
- A page that fails to draw says so, and the shell and the other pages still work.

The shell: a sidebar of four sections (Govern, Memory, Review, Audit), a header with breadcrumbs, the workspace, the policy and the viewer, and a palette (Ctrl+K, or `/` outside a field) over every page. Every page has its own address. Below 900 px the pages are behind a menu button, which Escape closes; a page chosen there takes the focus at its heading. Every page fits 360 px. Under a credential the viewer is the key's actor and is shown; without one the header takes a viewer.

## Pages of card GV24

| Page | Address | Shows | From |
|---|---|---|---|
| Overview | `#/govern` | the writes first, allowed, held and denied, over time and by rule; other changes, guards and other reads apart, since a read is nearly always allowed; how many guards were given nothing; the guard's median; what waits for someone; every act by operation and rule | `/events`, `/approvals`, `/findings`, `/guard/stats` |
| Guard latency | `#/govern/latency` | the served median against 10 ms and p99 against 50 ms, the same two limits in the headline, the table and the histogram; each stage's median against its share; a histogram per stage, cold paths, surfaces, deadlines, the snapshot's hit rate | `/guard/stats` |
| Decisions | `#/govern/decisions` | by rule, operation, scope and actor, a held write apart from the allowed ones; each denied, held or asked act with its reason | `/events`, `/approvals` |
| View as | `#/govern/view-as` | which of the viewer's own items the guard of an actor so described would be given, with level, category and rule | `/guard/view-as` |
| Withheld recall | `#/govern/withheld` | per purpose, guards and those that found nothing, and items no clearance reaches per category, in steps of five | `/guard/withheld` |
| Event log and chain | `#/govern/log` | whether the chain's links are consistent, its head, its checkpoint and age, what the statement says of itself, growth, every event with its reason in full and whose act it was | `/audit/export`, `/events`, `/events/attestations` |

## Gap matrix

The console is five parts: card GV24 (what stands today: its own six pages and the inspector's earlier ones, in one shell) and cards GV24b, GV24c, GV24d and GV24e. Every route, MCP tool and CLI command of Engram Govern is in one row below: in a part, or deliberately not in a console, with why; those of the products that are frozen are in [frozen-products.md](frozen-products.md). `packages/cli/test/console-coverage.test.ts` reads both documents' tables and fails when a route, a tool or a command has no row, has two, or is gone.

A command or a tool whose act must stay on the machine (a key made, a log sealed, a person erased, a report signed) is still in a part when the console shows what it left.

### Every route, tool and command

| Route | Part | Where, or why not |
|---|---|---|
| `/viewer`, `/policy` | GV24 | The header: who views, and the policy by name; the policy's own page is GV24b's |
| `/events`, `/events/attestations`, `/audit/export` | GV24 | Overview, Decisions, Event log and chain; the statement's download is GV24d's |
| `/guard/stats` | GV24 | Guard latency; the Overview's median |
| `/guard/view-as` | GV24 | View as |
| `/guard/withheld` | GV24 | Withheld recall |
| `/read`, `/read/{itemId}`, `/explain/{readId}`, `/grants`, `/who-can-read/item` | GV24 | Workspace and an item's page |
| `/approvals`, `/approvals/approve`, `/approvals/refuse` | GV24 | Approval queue |
| `/findings`, `/findings/resolve` | GV24 | Findings |
| `/knowledge/sources`, `/knowledge/lineage`, `/knowledge/conflicts`, `/knowledge/conflicts/resolve` | GV24 | Knowledge |
| `/diff` | GV24 | Scope diff |
| `/twin/disclosures` | GV24 | Who was told |
| `/guard` | GV24b | The Guard page, first of its pages |
| `/items/check` | GV24b | A write checked before it is made |
| `/policy/history` | GV24b | Policy: every recorded change of the policy and of an actor's memberships; the event log marks each today |
| `/policy/test`, `/policy/diff`, `/simulate` | GV24b | Policy: a candidate tested, compared and simulated |
| `/explain-absent`, `/scopes`, `/who-can-read/scope` | GV24b | Reach |
| `/retain` | GV24b | Retention: a scope swept, beside its dashboard |
| `/promote` | GV24b | Reach, on an item: a promotion asked for; a request already open is approved in the queue |
| `/erase` | GV24d | Erasure: what was erased, from the events; the act stays on the machine or in MCP, since it is final and signed there |
| `/supersede` | GV24e | Supersession plans |
| `/lint` | GV24e | Running a lint |
| `/export`, `/export/subject` | GV24e | Export and subject export |
| `/items/import` | GV24e | Import: a bundle's rows, each decided by the write gate |
| `/bypass` | GV24e | Blocked bypasses: the events it records; a hook calls it, never a page |
| `/health` | not in a console | For a machine that watches the server; every page says when the server does not answer |
| `/acts/plan` | not in a console | The words of a plan an agent must name; a person at the console acts as themselves |
| `/keys/record` | not in a console | Records a key an agent made for its person; keys are made on the machine, and the console never makes one |

| MCP tool | Part | Where, or why not |
|---|---|---|
| `memory_context` | GV24b | Reach: the viewer's scopes; the rest of its answer is about the session, and the header shows it |
| `memory_read`, `memory_get`, `memory_explain`, `memory_grants` | GV24 | Workspace and an item's page |
| `memory_write` | not in a console | A write is an agent's or a command's act; the console checks one before it is made (GV24b) and reviews what was written |
| `memory_events`, `engram_log_verify` | GV24 | Event log and chain: the events, and whether the links are consistent; the full check stays on the machine |
| `memory_guard_stats` | GV24 | Guard latency |
| `memory_view_as` | GV24 | View as |
| `memory_withheld_counts` | GV24 | Withheld recall |
| `memory_approvals`, `memory_approve`, `memory_reject` | GV24 | Approval queue |
| `memory_findings`, `memory_resolve_finding` | GV24 | Findings |
| `memory_sources`, `memory_lineage`, `memory_conflicts`, `memory_resolve_conflict` | GV24 | Knowledge |
| `memory_diff` | GV24 | Scope diff |
| `twin_disclosures` | GV24 | Who was told |
| `memory_guard` | GV24b | The Guard page |
| `memory_check` | GV24b | A write checked before it is made |
| `memory_policy_history` | GV24b | Policy: its history |
| `memory_policy`, `memory_policy_test`, `memory_policy_diff`, `memory_simulate` | GV24b | Policy |
| `memory_why_not`, `memory_who_can_read`, `memory_promote` | GV24b | Reach; who can read one item is on its page today |
| `memory_retain` | GV24b | Retention |
| `engram_log_checkpoint`, `engram_log_rollup`, `engram_log_seal`, `engram_log_rebuild` | GV24c | Log storage: what each left; the acts stay on the machine or in MCP |
| `engram_doctor` | GV24c | Stores and health |
| `engram_key_list`, `engram_key_create`, `engram_key_revoke`, `engram_operator_key_create`, `engram_operator_key_rotate`, `engram_signing_key_create` | GV24c | Keys: each by id, actor, source and expiry, never a key; making, rotating and revoking stay on the machine or in MCP |
| `engram_gateway_probe` | not in a console | It asks a running gateway one question with a credential the session's machine holds; the console holds none for a gateway |
| `engram_audit_export`, `engram_audit_verify` | GV24d | Audit statement: downloaded unsigned; signing and checking stay on the machine |
| `engram_audit_ropa` | GV24d | Record of processing |
| `memory_erase`, `engram_verify_receipt` | GV24d | Erasure: what was erased and how a receipt is checked |
| `memory_supersede` | GV24e | Supersession plans |
| `memory_lint` | GV24e | Running a lint |
| `memory_export`, `memory_export_subject` | GV24e | Export and subject export |
| `memory_import` | GV24e | Import |
| `engram_hook_install`, `engram_discover` | GV24e | Blocked bypasses and harness memory outside the stores: what they found; a page installs nothing and walks no folder |
| `engram_install` | not in a console | It writes an agent harness's own configuration on the user's machine, which a served page must not reach |

| Command | Part | Where, or why not |
|---|---|---|
| `read`, `read --item`, `explain`, `grants` | GV24 | Workspace and an item's page |
| `write` | not in a console | A write is an agent's or a command's act; the console checks one before it is made (GV24b) and reviews what was written |
| `events`, `log verify` | GV24 | Event log and chain; the check that says OK stays on the machine |
| `guard stats` | GV24 | Guard latency |
| `review list`, `review approve`, `review reject` | GV24 | Approval queue |
| `twin disclosures` | GV24 | Who was told |
| `guard` | GV24b | The Guard page |
| `check` | GV24b | A write checked before it is made |
| `policy history` | GV24b | Policy: its history |
| `policy`, `policy test`, `policy diff`, `simulate` | GV24b | Policy |
| `scopes`, `who-can-read`, `explain --absent`, `promote` | GV24b | Reach |
| `retain` | GV24b | Retention |
| `log checkpoint`, `log rollup`, `log seal`, `log rebuild` | GV24c | Log storage: what each left; the acts stay on the machine |
| `key create`, `key list`, `key revoke`, `operator-key create`, `operator-key rotate` | GV24c | Keys: read by id, never made or shown |
| `doctor` | GV24c | Stores and health |
| `audit export`, `audit verify` | GV24d | Audit statement |
| `audit ropa` | GV24d | Record of processing |
| `erase`, `verify-receipt` | GV24d | Erasure: what was erased and how a receipt is checked; the act stays on the machine |
| `supersede` | GV24e | Supersession plans |
| `lint` | GV24e | Running a lint |
| `export`, `export --subject` | GV24e | Export and subject export |
| `import` | GV24e | Import |
| `hook claude-code`, `hook codex`, `hook install` | GV24e | Blocked bypasses: what the hooks recorded; a page installs none |
| `discover` | GV24e | Harness memory outside the stores: its counts, from the machine that walked them |
| `serve`, `gateway`, `mcp`, `tui` | not in a console | They start a surface; the console is one of them |
| `mcp install` | not in a console | It writes an agent harness's own configuration on the user's machine, which a served page must not reach |

### What no route answers yet

| What | Part | Today |
|---|---|---|
| Every checkpoint, rollups, sealed segments, the snapshot at open | GV24c | no route yet |
| Durability mode, batch commits, the text index, the snapshot's bounds | GV24c | no route yet |
| What an external retriever proposed and was admitted | GV24c | from the guards' own events; the Guard page (GV24b) shows it for one guard |
| API keys, the operator key's status, stores, adapters, doctor | GV24c | no route yet |
| The record of processing | GV24d | no route yet |
| Decision-export status: whether decisions leave as spans or lines, where to, and what failed | GV24e | no route yet |

## Cards that follow

- [GV24b](../tasks/GV24b.md): the governance pages, all on routes that exist, and the earlier screens in the console's design.
- [GV24c](../tasks/GV24c.md): the operator's pages, behind one new operator's route.
- [GV24d](../tasks/GV24d.md): audit, erasure and whose act each was.
- [GV24e](../tasks/GV24e.md): what no other part covers: supersession plans, running a lint, export, import, blocked bypasses, the decision export and harness memory outside the stores.
