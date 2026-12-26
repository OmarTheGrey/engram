# GV24b The Govern console's governance pages: the guard, policy, reach, review and retention, and the item's words beside its request

Status: not started. Paths: packages/ui/src/ (new pages and the earlier screens), packages/view/src/govern.ts, packages/view/test/, packages/ui/test/, packages/cli/src/tui/, test/e2e/govern-pages.e2e.test.ts (new), fixtures/workspaces/govern/, docs/design/govern-console.md, docs/log/.

Written on 2026-12-25 by card GV24's builder, on the lead's words of that day ("make sure the govern console is a comprehensive web app with proper non slop design and professional styling and has everything gover ndoes or oversees accessible and has many dashboards to clarify operations and provide observability as much as possible"), as the second part of that card's split. Amended the same day by GV24's independent review: the item's words beside its request come first, then the Guard page, and the changes to what stands below; human times on the earlier pages, once an item here, were done in GV24 on 2026-12-26. Amended again that day on the lead's words that take the frozen products out of the console (docs/log/2026-12-26-gv24-decision-govern-only.md): the page of withholds and pauses is dropped, and so is the restyling of the screens that are no longer there. Lane: product. Phase: 5. Effort: L.

Goal: every governance capability an existing route serves has a page of the console. The inspector's earlier screens took the console's design in GV24's polish. No new route, unless item 1's decision takes one.

First of all, before any page:

1. The words of an item an approver may decide on, shown first in its request in the approval queue, above its id, scope and route. Today a request names its item by an id alone, which tells an approver nothing of what they decide. The constraint: a candidate is not returned by a read, and `/approvals` carries no content. No route that Govern's console calls gives a candidate's words to anyone. The card therefore decides, in a `decision` entry before any code, who may see a candidate's words, by which rule, and through which recorded act (seeing them is a disclosure, so it leaves an event), with its disclosure class and a leak probe.

Pages, each with the console's states (docs/design/govern-console.md):

2. Guard, the first page built, once card GV34 merges: runs `/guard` as the viewer with a question, a purpose, a deadline, a cap and an audience, and shows the answer: whom it was asked for (card GV34: the audience's size, that only what every one of them may read was released, and that an id the server cannot resolve refuses the whole guard), whether admission control refused it (card GV22: overloaded, or the actor past its rate or its share of the queue), each item with its level, its category, its score's parts and the reason it was admitted, and what was cut and at which stage. It says before it runs that the guard is recorded as the viewer's read. A served guard is timed by the server's own statistics; the page times nothing.
3. Policy: the document read as tables (write rules, the read matrix, clearance per group, purpose and category, retention), a candidate tested (`/policy/test`), diffed with every widening of the ceiling marked (`/policy/diff`) and simulated (`/simulate`). Nothing writes a policy. Its history too (card GV32b, `/policy/history`): each recorded change of the policy and of an actor's memberships, with the old and new sha256, who opened the log and the event it is; and, on Decisions, which policy each decision was made under where the log records its sha256.
4. Reach: the viewer's scopes (`/scopes`), who can read a scope or an item (`/who-can-read/*`), why an item was not in a read or a guard (`/explain-absent`), and a promotion asked for (`/promote`).
5. A write checked before it is made (`/items/check`).

Changes to what stands:

6. Each request told in a sentence (who asked, for what, into which scope, until when, and who may decide it), not in a row of ids: "role:lead (route team)" is a policy's own words, and an approver reads "a lead of the team".

Every page:

7. A time range on every dashboard, in the address, so a view can be sent to someone.
8. From a bar, a column or a figure to the events it counts: Decisions opened with the same filter.
9. Each page refreshes itself at an interval the viewer sets (off by default), keeping what is typed, the row that has the focus and the scroll, and stopping while the tab is hidden; its as-of time says when. A page whose load records a read (the Workspace, an item's page) never refreshes itself.

From GV24's last recheck, the reviewer's wishes:

10. The event log's Operation filter offers guards, which the log records as reads, apart from other reads.
11. A time shows its seconds where two events of one table share a minute, so their order can be read.
12. A chart's dates say their year.

Dashboards, from `/events`, `/approvals` and `/findings`: guards over time, by purpose, with those given nothing and those a deadline cut, from the viewer's own guards (the operator's counts over everyone are `/guard/stats` and `/guard/withheld`); approvals opened, decided and expired over time with the backlog's age; findings by lint and severity over time; retention's retirements and evictions by scope and class, with a scope swept from the page (`/retain`); the write gate's holds and denials over time by rule.

Also: card GV52's row 17, which card GV24 left: the terminal interface's guard form shows both counts of a guard over a retriever's ids (proposed and admitted), with an offline demo.

MCP (plan rule 8): none added; each page's capability is a tool already.

Depends on: GV24; GV34 for the Guard page's audience.

Acceptance: `make test-e2e` with the pages' cases, among them a viewer who sees nothing of a scope it may not read on each page, with and without the noninterference option; `pnpm exec vitest run --project @engram/view --project @engram/ui`; `make lint`.

Guard: no route but item 1's, no core change but item 1's, if its decision entry takes one; decisions byte for byte unchanged. The Guard page is a surface of `Plane.guard`: its answer is probed by the leak suite as the route is.

Out of scope: writing a policy from the browser (ADR 0073, decision 21); the operator's pages (GV24c); audit and erasure (GV24d).
