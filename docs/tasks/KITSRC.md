# KITSRC A framework kit refuses a credential that is not model-sourced

Status: done, merged in #206 (`fb81b408`, 2026-12-02); built on branch a3-kitsrc. Paths: `packages/kit/src/index.ts`, `packages/kit/test/kit.test.ts`, `packages/kit/test/conformance/suite.ts`, `packages/kit/test/conformance/subjects.ts`, `packages/kit/README.md`, `docs/log/2026-12-01-kitsrc-*.md`.

From card ADRC's question 2 and the lead's answer of 2026-12-01, "Kit refuses non-model keys" (`docs/tasks/lead-decisions.md`, "The lead's answers, 2026-12-01"). Lane: product. Week: W10 (7 to 13 December) or later; no pilot config runs the kit, so it is not tied to a pilot. Effort: S. Read AGENTS.md, `docs/conventions/testing.md`, ADRs 0042 and 0047 with their amendments of 2026-12-01, and `modelSourced` in `packages/cli/src/mcp.ts` before starting.

Goal: A kit built on `@engram/kit` makes no call through a credential whose source is not `model`: on a server that answers for a credential, it reads `GET /api/v1/viewer` once and refuses, with an error naming the credential's source and actor, when the source is not `model` (the lead's answer) or the actor is not the kit's (card ADRC's design, mirroring `modelSourced`); on a server under the loopback waiver it proceeds as today.

Why: ADR 0047, decision 6, says framework writes carry source `model`; ADR 0042, decision 4, has a credentialed server use the credential's source, so a kit given a user-sourced key wrote as `user` (`docs/decisions/consistency.md`, pair R3, finding F2; `packages/server/src/auth.ts`). The lead chose the kit's refusal over letting a kit act with its credential's source. `engram mcp --server` already refuses the same way (card E8.8).

Sources: ADR 0047's and ADR 0042's amendments of 2026-12-01; `docs/log/2026-12-01-adrc-finding-kit-source.md`; `docs/log/2026-12-01-adrc-decision-lead-kit-refuses.md`; `packages/cli/src/mcp.ts` (`modelSourced`, its fail-closed reading of `credential`).

Steps:

1. Tests first, in `packages/kit/test/kit.test.ts`, on the real server app in process (`packages/server`) with a key file, no network: a kit with a user-sourced key makes no `remember` or `recall` call and fails with an error naming source `user`; a kit with a model-sourced key of its own actor works as today; a key of another actor is refused before any call; a server under the waiver (`credential: false`) works as today; a server whose `/viewer` answer carries no `credential` field is refused (fail closed, as `modelSourced` is).
2. The check in `packages/kit/src/index.ts`: once per kit, before its first call, awaited by that call, and cached. `createKit` stays synchronous, so a kit built and never used makes no request.
3. The conformance suite (`@engram/kit/conformance`) gains one case so every adapter on the kit (`@engram/ai-sdk` first) inherits the refusal.
4. `packages/kit/README.md`: drop "Until then, give a kit only a model-sourced key" once the check is built.
5. A `change` entry; a `decision` for any choice step 2 leaves open.

Files: packages/kit/src/index.ts, packages/kit/test/kit.test.ts, packages/kit/test/conformance/suite.ts, packages/kit/README.md, docs/log/.

Depends on: Nothing unmerged (cards E8.8 and E8.14 are merged).

Decision: whether the check runs at the first call or at an explicit async `ready()`; the error type (a typed rejection carrying no event, since no call was made).

Acceptance: `make test-one T=packages/kit/test/kit.test.ts`, the ai-sdk project's tests (`ENGRAM_OFFLINE=1 pnpm exec vitest run --project @engram/ai-sdk`), and `make lint`.

Risks: A server from before card E8.8 answers `/viewer` without `credential`; the kit refuses it, as `engram mcp` does, which a user of an old server sees as a break.

Must not move: no route, no schema, no registered config or preset; the kit's dependency closure stays free of pi, stores, the server and the CLI (its conformance suite checks it), so the tests reach the server only from the test files.

Out of scope: a kit that acts with its credential's source (the alternative the lead did not choose); the MCP surface, which already refuses.
