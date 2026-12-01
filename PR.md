## Card

X23 The request-identity check: every model request the same on files, Mem0 and Letta (and card A6's MCP memory store), ADR 0035's store half of H4 and Gate D's "two stores".

## Plan

1. A failing test first (`packages/runner/test/request-identity.test.ts`). A planted store that reads back altered text fails the check, which names the first differing (item, condition, seed, call). A store that only lists in another order passes, since core ranks ties by item id. The four real stores agree on the committed cassettes.
2. `files` and `mcp-memory` join the runner's `STORES`, each opened in a fresh temporary folder that `closeStore` removes. No registered config names them.
3. `research/configs/h4-request-identity.json` holds the runner config it replays: the fixture subset's smallest checkpoint per query type, C2 to C5, seeds 1 to 3, preset medium, the four stores, and a scripted write, read and answer. Cassettes are recorded by a new `make fixtures` line into `fixtures/cassettes/h4-request-identity/`.
4. `packages/runner/src/research/request-identity.ts` hashes every request: its prompt hash, read from the cassette entry after checking that the entry hashes to its key. `scripts/request-identity.ts` and `research/scripts/h4_request_identity.py` write the result byte-stable, with a MANIFEST row, register and page sections, and the claims ledger's `h4-stores` at measured model-free.
5. The READMEs, the backlog row, ADR 0035 (dated amendment), README and positioning; log entries.

## Acceptance

Acceptance: `make test-one T=packages/runner/test/request-identity.test.ts`, then `make test-repro` with the new row

## Evidence

`research/results/h4-request-identity.json` (sha256 f4eb03c79395ce78cd6021577fb3f5f98fb371a3c8f6a6af0cff4cd35fe4a783, two runs byte-identical):

```
request-identity: 144 sessions on files, mem0, letta, mcp-memory, 108 calls compared, 0 differing; 432 from cassettes, 0 new
totals {"agree": 108, "calls_compared": 108, "cassette_hits": 432, "differ": 0, "new_calls": 0, "requests_hashed": 432}
identical true
```

The planted newline store fails at `{"item": "gatemem/household_..._ckpt_01", "condition": "C2", "seed": 1, "call": 3}`. C2, C3 and C4 differ at call 3. C5 agrees throughout, since it reads the plane's projection.

## Log entry

- docs/log/2026-12-01-x23-change-request-identity-check.md
- docs/log/2026-12-01-x23-change-measurement-wording.md
- docs/log/2026-12-01-x23-measurement-request-identity.md
- docs/log/2026-12-01-x23-decision-configuration-replayed.md
- docs/log/2026-12-01-x23-decision-request-hash.md
- docs/log/2026-12-01-x23-decision-planted-store.md
- docs/log/2026-12-01-x23-decision-store-seam.md
- docs/log/2026-12-01-x23-decision-one-config-and-failure.md
- docs/log/2026-12-01-x23-decision-claim-tier.md
- docs/log/2026-12-01-x23-finding-a6-store-in-the-check.md
- docs/log/2026-12-01-x23-finding-probe-cwd-leak.md

## Checklist

- [x] acceptance command passes locally (the test file; the new row run twice, byte-identical; full test-repro left to the orchestrator)
- [ ] make test passes (left to the orchestrator; the runner and adapters projects pass)
- [x] tests required by docs/conventions/testing.md are included
- [x] docs/deps.md updated if a dependency was added (none added)
- [x] docs/absorbed.md and NOTICE updated if code or data was copied or ported (nothing copied)
- [x] AGENTS.md updated if a rule or command changed (no command changed)
- [x] ADR added if a choice another card could have made differently (a dated amendment to ADR 0035; no new ADR)
- [x] no em dashes in prose

🤖 Generated with [Claude Code](https://claude.com/claude-code)
