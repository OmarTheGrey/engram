## Card

E9.13 Crypto-shredded erasure in offboarding (absorb plan 2, pull request 24 of 30). With `erasure.mode: shred`, a person scope's content is sealed under its data key on write, and offboarding destroys the key and records it. Redaction stays the default.

## Plan

1. `packages/core/src/crypto/seal.ts`: Remnic's AES-256-GCM envelope (MIT, `01adfceedee8`), copied with a synthetic IV since core draws no randomness.
2. `packages/core/src/crypto/sealed.ts`: a person scope's content sealed as an `engram:sealed:v1:` string where `appendEvent` stores, projects and chains it, and the evidence of lints about the scope; every reader in core parses through `parseEvent` and `parseItem`. A handle seals once `createPlane` finds shred and the new `PlaneDeps.keyProvider`; shred without one is refused.
3. Write path: a write into a shredded person scope is refused (`engram/erasure/shredded`); a sealed store record that does not open is refused by adoption (`engram/adopt/sealed`); the scope's key is made before a store write.
4. Offboarding: the report's transaction shreds the key (a tombstone even for a scope never keyed), unless a store failure kept an item back; the reason names the versions; `not_reached` states the per-store guarantee and the operator-key caveat; SQLite runs with `secure_delete` and the WAL is truncated after a shred.
5. The files adapter's sealing wrapper (`sealFilesAdapter`), with the conformance suite run on it.
6. `erasure.mode`'s row deleted from `NOT_BUILT_YET`; the Cedar export takes `redact` as absent and `shred` with a header line (ADR 0041).
7. Card X19's residue check under shred as a new proof-of-concept row, `research/results/h3-erasure-residue-shred.json`, X19's own row unchanged.
8. ADR 0051's amendment of 2026-12-01 records what the card settled.

## Acceptance

Acceptance: `make test-one T=packages/core/test/unit/crypto/seal.test.ts && make test-invariants && uv run python research/scripts/h3_erasure_residue.py --config research/configs/h3-erasure-residue-shred.json --out research/results/h3-erasure-residue-shred.json`

## Evidence

A shred plane over the fake store and the fake key provider (the run behind `packages/core/test/unit/crypto/seal.test.ts`):

```
stored write event, item.content: engram:sealed:v1:1:AWs8mH2OQ_xSglr5U_TyXzTkIoiUqsFCQqRLC5TPm...
read back through the plane: Alice's door code is 4417.
data key: {"state":"live","version":1,"kek":"kek-1","alg":"aes-256-gcm","created_at":"2026-12-01T01:00:00.000Z"}
report event: engram/offboard/report | offboarded person:alice: 1 items erased, 0 handed over in 0 role scopes; data key version 1 of person:alice shredded (ADR 0051); closes the erasure begun at event 01920000-0000-7000-9000-000000000002
data key: {"state":"shredded","version":1,"shredded_at":"2026-12-01T02:00:00.000Z"}
a copy of the stored event, opened after the shred: [erased]
a write after: deny engram/erasure/shredded | person:alice was offboarded and its data key (version 1) shredded: under erasure.mode shred an offboarded person scope stays empty until the person is added again (ADR 0051, decision 5)
```

`research/results/h3-erasure-residue-shred.json` (proof of concept, sha256 `59c19288...abce`), against card X19's row under redaction: canary text in the log's bytes 0 of 160 on both backends (redaction: SQLite file 135 to 139, WAL 84 to 110; Postgres heap 156 to 157, WAL 160); SQLite and files 2 of 200 found anywhere (147), both provenance hashes; Postgres keeps all 20 wrapped keys in heap and WAL (SQLite none), so its copies reopen with the operator key until a rotation; unsealed stores unchanged (Mem0's files 139, Letta's git objects 160).

Rows rerun unchanged: `h3-erasure-residue` (`45b037c2...8426`), `h1-gate-mutation-audit` (`842da604...0107`, the rebuild mutant rewritten, 32 of 34 killed as before), `h1-quint-trace-replay`, `h1-consent-gate`, `h1-audit-report`, `h1-drift-fixture`. Not rerun: `h2-cedar-properties` (needs the pinned cvc5 fetched) and the rest, for the orchestrator's `make test-repro`.

## Log entry

- `docs/log/2026-12-01-e9-13-change-files-wrapper.md`
- `docs/log/2026-12-01-e9-13-change-offboard-shred.md`
- `docs/log/2026-12-01-e9-13-change-option-built.md`
- `docs/log/2026-12-01-e9-13-change-residue-shred.md`
- `docs/log/2026-12-01-e9-13-change-seal.md`
- `docs/log/2026-12-01-e9-13-change-write-path.md`
- `docs/log/2026-12-01-e9-13-decision-adopt-sealed-rule.md`
- `docs/log/2026-12-01-e9-13-decision-adr-amendment.md`
- `docs/log/2026-12-01-e9-13-decision-cedar-header.md`
- `docs/log/2026-12-01-e9-13-decision-defence-in-depth.md`
- `docs/log/2026-12-01-e9-13-decision-files-search.md`
- `docs/log/2026-12-01-e9-13-decision-handle-registry.md`
- `docs/log/2026-12-01-e9-13-decision-keep-key-on-failure.md`
- `docs/log/2026-12-01-e9-13-decision-new-row.md`
- `docs/log/2026-12-01-e9-13-decision-no-surface-provider.md`
- `docs/log/2026-12-01-e9-13-decision-seal-at-append.md`
- `docs/log/2026-12-01-e9-13-decision-shredded-opens-to-marker.md`
- `docs/log/2026-12-01-e9-13-decision-simulate-unsealed.md`
- `docs/log/2026-12-01-e9-13-decision-synthetic-iv.md`
- `docs/log/2026-12-01-e9-13-decision-tombstone.md`
- `docs/log/2026-12-01-e9-13-decision-two-files.md`
- `docs/log/2026-12-01-e9-13-failure-adoption-test.md`
- `docs/log/2026-12-01-e9-13-failure-conformance-keys.md`
- `docs/log/2026-12-01-e9-13-failure-heredocs.md`
- `docs/log/2026-12-01-e9-13-failure-missing-rule-ids.md`
- `docs/log/2026-12-01-e9-13-failure-mutant-moved.md`
- `docs/log/2026-12-01-e9-13-failure-test-assumptions.md`
- `docs/log/2026-12-01-e9-13-finding-dogfood.md`
- `docs/log/2026-12-01-e9-13-finding-pi-mirror.md`
- `docs/log/2026-12-01-e9-13-finding-postgres-keys.md`
- `docs/log/2026-12-01-e9-13-finding-readable-residue.md`
- `docs/log/2026-12-01-e9-13-finding-schema-comment.md`
- `docs/log/2026-12-01-e9-13-finding-surfaces.md`
- `docs/log/2026-12-01-e9-13-measurement-erasure-residue-shred.md`
- `docs/log/2026-12-01-e9-13-measurement-guard-rows.md`
- `docs/log/2026-12-01-e9-13-measurement-mutation-check.md`

## Checklist

- [x] acceptance command passes locally
- [ ] make test passes (left to the orchestrator's serial run, per the load rule; the whole `@engram/core`, `@engram/adapters` and `@engram/bench` projects pass)
- [x] tests required by docs/conventions/testing.md are included
- [x] docs/deps.md updated if a dependency was added (none added: node:crypto only)
- [x] docs/absorbed.md and NOTICE updated if code or data was copied or ported (ADR 0037)
- [x] AGENTS.md updated if a rule or command changed (no command changed)
- [x] ADR added if a choice another card could have made differently (ADR 0051's amendment)
- [x] no em dashes in prose

🤖 Generated with [Claude Code](https://claude.com/claude-code)
