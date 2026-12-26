# GV24d The Govern console's audit pages: reports, erasure and receipts, the record of processing, and whose act each was

Status: not started. Paths: packages/ui/src/ (new pages), packages/view/src/govern.ts, packages/server/src/routes.ts, packages/server/src/contract.ts, packages/server/src/disclosure.ts, packages/server/test/, packages/mcp/src/agent/tools.ts, test/e2e/audit.e2e.test.ts (new), sdk/ and packages/ui/src/api/ (by `make api` only), docs/log/.

Written on 2026-12-25 by card GV24's builder, on the lead's words of that day ("make sure the govern console is a comprehensive web app with proper non slop design and professional styling and has everything gover ndoes or oversees accessible and has many dashboards to clarify operations and provide observability as much as possible"), as the fourth part of that card's split. Lane: product. Phase: 5. Effort: M.

Goal: what an auditor asks for has a page.

1. Audit statement: a window's counts by decision, operation and rule for the viewer (`/audit/export`), its head, checkpoint and policy hash, downloaded unsigned with the command that signs and verifies it.
2. Erasure: offboardings the viewer may see, from the events: begun, reported, what was handed over by count, and how a receipt is verified. The act itself stays on the machine and in MCP.
3. Record of processing: `engram audit ropa`'s fields over a new route, `POST /audit/ropa`, the operator's as the statistics are; under the option, the policy's fields without counts, as the MCP tool answers.
4. Whose act it was: acts by how their actor was verified, delegated ones apart (`/events/attestations`), by session and surface where the attestation names one. The notices a delegated act leaves its person (`/notices`) belong to a frozen product and are not shown (docs/log/2026-12-26-gv24-decision-govern-only.md).

MCP (plan rule 8): `engram_audit_ropa` exists; its answer over the route is the same.

Depends on: GV24.

Acceptance: `make test-e2e` with the pages' cases; `pnpm exec vitest run --project @engram/server`; `make api-check`; `make test-invariants`.

Guard: each page counts only the viewer's own timeline, or is the operator's and refused as such; a leak-suite probe and a disclosure entry for the new route.

Out of scope: a certification of any kind; erasing or signing from the browser.
