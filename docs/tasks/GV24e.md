# GV24e The Govern console's last part: supersession, lints, export, import, bypasses, the decision export and discovery

Status: not started. Paths: packages/ui/src/ (new pages), packages/view/src/govern.ts, packages/view/test/, packages/ui/test/, packages/server/src/routes.ts, packages/server/src/contract.ts, packages/server/src/disclosure.ts, packages/server/test/, packages/mcp/src/agent/tools.ts, packages/mcp/skill/engram/references/loops.md, docs/design/govern-console.md, test/e2e/govern-rest.e2e.test.ts (new), fixtures/workspaces/govern/, sdk/ and packages/ui/src/api/ (by `make api` only), docs/log/.

Written on 2026-12-25 by card GV24's builder after that card's independent review, which found capabilities in no part of the split. The lead's words of that day: "make sure the govern console is a comprehensive web app with proper non slop design and professional styling and has everything gover ndoes or oversees accessible and has many dashboards to clarify operations and provide observability as much as possible". The fifth part of card GV24's split. Amended on 2026-12-26 on the lead's words that take the frozen products out of the console (docs/log/2026-12-26-gv24-decision-govern-only.md): facet grants, ingest and Distill are dropped. Lane: product. Phase: 5. Effort: L.

Goal: what Govern does or oversees that no other part of the console covers has a page.

Pages on routes that exist:

1. Supersession: for an item whose lineage names older versions, the plan (`/supersede`): the head of its chain and, per older version, a proposed close or a review flag with its reason; each close accepted on its own, never all at once.
2. Lints: one scope's deterministic lints run (`/lint`), its findings then opened in Findings, and when each scope was last linted, from the run records the viewer may see.
3. Export: the viewer's own bundle (`/export`) and a subject export (`/export/subject`), each with its counts per class before it is saved, and that the export is recorded. The browser saves what the route answers; encryption stays with the command, and the page says so.
4. Import: a bundle's rows, each decided by the write gate (`/items/import`).
5. Bypasses blocked: each write a hook stopped before it reached a store, over time, by harness and store, from the events `/bypass` left that the viewer may see.

Pages that need an answer no route gives, each the operator's as the guard's statistics are, refused under `responses.noninterference`, with a disclosure entry and a leak probe:

6. The decision export: on or off, its kind (spans or lines), the host it sends to and never a credential, what was sent and what failed since the server started.
7. Harness memory outside the stores: the counts per harness and kind of the last `engram discover`, with its time, given by the machine that ran it. A count and never a path or a word: a memory file is not opened (AGENTS.md, rule 12).

MCP (plan rule 8): the decision export's status as a tool in the `govern` toolset, with a surface test and a skill example; every other page's capability is a tool already.

Depends on: GV24. Card GV24c's operator route may carry items 6 and 7 if it is built first.

Acceptance: `make test-e2e` with the pages' cases, among them a viewer who sees nothing of a scope it may not read on each page, with and without the noninterference option; `pnpm exec vitest run --project @engram/view --project @engram/ui`; `make test-one T=packages/cli/test/console-coverage.test.ts` with these rows moved to built; `make api-check`; `make test-invariants`.

Guard: decisions byte for byte unchanged; each act is one call the plane decides.

Out of scope: calling a model; walking a folder from a served page; installing a hook or a harness; encrypting in the browser.
