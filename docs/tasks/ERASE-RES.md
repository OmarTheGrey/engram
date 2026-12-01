# ERASE-RES Erased content does not linger in a store

Status: in progress on branch a3-erase-res.

From the closing round of 2026-12-01, under the lead's delegation: the follow-up cards E1.7, X19 and E9.13 each left for a later erasure card. Like the open absorb cards, it merges when ready, not tied to the tag (`docs/tasks/lead-decisions.md`, the lead's answers of 2026-12-01, answer 6). Lane: plane. Week: W10. Effort: M. Read AGENTS.md, `docs/architecture.md` ("Write path", "Erasure"), ADR 0010 with every amendment (E1.7's of 2026-11-28 last), ADR 0051 with its amendment of 2026-12-01, and `packages/core/src/plane/adopt.ts`'s header before starting.

Goal: A record an erasure could not delete from a store under an erased or swept id is deleted by the next adoption of its scope, not only refused; and under `erasure.mode: shred` the Mem0 and Letta stores keep a person scope's content sealed, so shredding the key leaves their own files and Letta's git history unreadable.

Why: Three findings left erased content in a store:
1. adoption refuses a record left under an erased id after an erasure that found no record at its ref, or in a store that refused the delete, but never deletes it (E18-F7, kept by card E1.7: `docs/log/2026-11-28-e1-7-decision-f7.md`), and the put-back leftover of a failed sweep delete reaches the same end state (`docs/log/2026-11-28-e1-7-finding-put-back-delete-throws.md`, the "known limit" test of `packages/core/test/unit/plane/erasure-gaps.test.ts`);
2. card X19 measured that residue, two records of 200 in every run (`docs/log/2026-11-28-x19-finding-e1-7-residue.md`), and said a purge at adoption would bring the live residue to zero;
3. card E9.13 sealed only the files store; Mem0's own files keep 139 of 160 countable canaries' text and Letta's git objects all 160 after a shredding offboarding (`research/results/h3-erasure-residue-shred.json`, ADR 0051's amendment, item 6).

Sources: the findings above; ADR 0010's amendments (RV4 I-1, E2.6 P50-2, V-9, V-10, E1.7); ADR 0051, decisions 4, 5, 8 and its amendment; `packages/adapters/src/files/sealed.ts`; `packages/bench/src/residue/check.ts`.

What already exists (checked on main at `fb53c1ca`): adoption refuses and deletes (`PURGE_CLAUSE`) a record under an erased or swept id whose record the erasure deleted, and retries a failed delete quietly, recording only a changed outcome (`purgeOutcome` in `packages/core/src/plane/adopt.ts`, V-9, V-10, E1.7's recheck under the lock); it refuses without deleting a record under the erased id that holds content the erasure left in a store or found nowhere (`erasedStoreContent`, `LEFT_CONTENT_CLAUSE`, `NOT_FOUND_CLAUSE`), and the same content under another id in the scope (`erasedScopeContent`, RV4). Under shred, `sealFilesAdapter` seals a person scope's content in the files store through core's `sealForStore` and `openFromStore`, marked by `markSealingStore`, and adoption refuses a record that does not open (`engram/adopt/sealed`).

Steps:

1. Tests first, mutation-checked: a record left under an erased id (moved store, refused delete, put-back leftover) is refused and deleted by the next adoption, its failed delete recorded once and retried; a sealed record under an erased id whose key was shredded is deleted too; what stays refused and kept is unchanged (a record at a ref an item outside the scope holds, a record under another id, an edited record under the erased id, which adopts).
2. `packages/core/src/plane/adopt.ts` `erasedRefusal`: such a record under its erased id, with no projected item under that id or at its ref, is refused with `PURGE_CLAUSE` and purged as the other erased records are; the "known limit" test becomes the test that the leftover is purged.
3. Sealing wrappers `sealMem0Adapter` and `sealLettaAdapter` beside `sealFilesAdapter`, one shared helper; each passes the conformance suite through its wrapper; Mem0's search ranks opened content, Letta's matches it by the adapter's own rule.
4. The offboarding report under shred says that a sealing store's own history holds the erased versions sealed; under redaction what Letta's git history keeps is stated (ADR 0010 amendment), and a history rewrite is decided out of scope.
5. The residue check: under shred Mem0 and Letta behind their wrappers; after the offboardings each person scope is adopted once, so the purge is measured. Rerun `h3-erasure-residue-shred` and `h3-erasure-residue`, one at a time; record their new sha256s, measurement entries, the claims' tiers, `make results-register`, `make results-page`, `make claims-ledger`.
6. Prove no registered byte moves: every other MANIFEST row the change can reach, the invariants and the stateful model.

Files: docs/tasks/ERASE-RES.md, packages/core/src/plane/adopt.ts, packages/core/src/plane/offboard.ts (the report's text only), packages/core/test/unit/plane/erasure-gaps.test.ts, packages/core/test/, packages/adapters/src/sealing.ts (new), packages/adapters/src/files/sealed.ts, packages/adapters/src/mem0/sealed.ts (new), packages/adapters/src/letta/sealed.ts (new), packages/adapters/src/letta/index.ts (its search rule exported), packages/adapters/src/index.ts, packages/adapters/test/, packages/bench/src/residue/, research/configs/h3-erasure-residue.json, research/configs/h3-erasure-residue-shred.json, research/scripts/h3_erasure_residue.py (its docstring), research/results/h3-erasure-residue.json, research/results/h3-erasure-residue-shred.json, research/results/MANIFEST.md, research/configs/claims.json, docs/research/results.md, docs/research/results.html, docs/research/claims.md, docs/decisions/0010-retention-retires.md and 0051-crypto-shredded-erasure.md (dated amendments), specs/README.md (the known limit), docs/tasks/backlog.md, docs/roadmap.md, docs/log/

Depends on: E1.7 (merged), X19 (merged), E9.13 (merged, #203).

Decision: whether a record under another id holding erased content is purged too; whether the sweep deletes the leftover or only adoption does; how a sealed Mem0 store searches; whether a Letta history rewrite is in scope; whether the residue check adopts after the offboardings, and in which rows.

Acceptance: `make test-one T=packages/core/test/unit/plane/erasure-gaps.test.ts`, `make test-one T=packages/adapters/test/mem0/sealed.test.ts`, `make test-one T=packages/adapters/test/letta/sealed.test.ts`, `make test-invariants`, and the two residue rows rerun by `uv run python research/scripts/h3_erasure_residue.py --config <config> --out <result>`

Risks: The purge deletes bytes in a store the plane does not own; it must delete only a record the erasure owed (under the erased id, holding the erased content or sealed under the shredded key) and never one another item holds. A sealed store is unreadable to every client but the plane (Letta reads ciphertext in its prompt files; Mem0's own search ranks nothing).

Must not move: every registered config, preset, cassette and fixture's expected output; every MANIFEST row but the two residue rows. Redaction stays the default; no registered config sets shred; no surface supplies a key provider yet.

Out of scope: rewriting a store's native history (git filter-repo on a Letta repository); purging a record under another id that holds erased content; a key provider for the surfaces (ADR 0051 amendment, item 8); Mem0's entity store and BM25 ranking over sealed content; any `schema_version` bump.
