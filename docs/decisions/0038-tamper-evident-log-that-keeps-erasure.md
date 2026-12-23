# ADR 0038: A tamper-evident event log that keeps erasure possible: a side-table hash chain over a content-free skeleton, with signed checkpoints

Status: accepted, 2026-11-21, under the lead's delegation of that day (`docs/tasks/lead-decisions.md`, item 49, option a); the lead may overturn it
Deciders: the orchestrating session, under the lead's delegation of 2026-11-21; drafted by the absorb plan (`docs/tasks/absorb-plan.md`, card E1.6)
Supersedes: nothing. It amends ADR 0003 (the event log is the source of truth) with a way to detect that the log was changed.

## Context

- **The log is trusted, and nothing protects it.** Every guarantee Engram gives is read off the event log: replay, explanation, the invariants, the dogfood report. The log is append-only by convention. A row edited in SQLite or Postgres is not detected by anything.
- **A plain hash chain breaks on erasure.** Offboarding (card E9.7, ADRs 0021 and 0010) redacts the content, the provenance reference and the evidence hash an erased item carries in every earlier event. A chain that hashes event bodies would stop verifying at the first erasure. Immutability and the right to erasure pull in opposite directions.
- **What exists to absorb.** The sweep found working designs under permitted licences: a hash chain with a genesis and a read-index cross-check (huqan, Apache-2.0), an ordered verifier with a tamper test matrix (world-model-mcp, MIT), Ed25519 signed head checkpoints (octopus-blackboard, Apache-2.0), and the tree and checkpoint formats of RFC 6962 and C2SP's tlog-checkpoint.
- **Constraints.** No change to the event body schema (rule 5 would make it a schema PR, and committed results hash event files). Core does no key I/O. Both Db backends.

## Decision

1. **A side table, not a new event field.** A table created in `packages/core/src/db/migrate.ts` holds, per event sequence number, the chain hash and what point 2 adds to it. `schema.ts` and the event bodies do not change, so every committed result and fixture stays byte-identical.
2. **The chain hashes the whole event, with the parts an erasure rewrites replaced by salted commitments.** The hashed record, the skeleton, is the event body in canonical form with exactly these parts swapped for commitments, because they are what `packages/core/src/plane/offboard.ts` rewrites:
   - in an event that carries an item: `item.content`, `item.provenance.ref`, `item.provenance.hash` and `item.provenance.session_entry_id` (the function `redacted`);
   - in a lint event: the evidence part of `reason`, after its `<lint id> (<severity>): ` head (the function `redactedLintReason`), or the whole reason when it has no such head. The head is hashed as it is.
   - (Amended 2026-12-23 by card GV9: in an event that carries an item, also `item.sensitivity` and `item.category`, each only when the item holds it. See "Amendment (2026-12-23, card GV9): the label is a committed part" below.)

   Everything else is hashed as it is: `id`, `seq`, `ts`, `op`, `item_id`, `actor`, `scope_from`, `scope_to`, `decision`, `policy_id`, `usage`, `item_ids`, `schema_version`, the reason of every event that is not a lint event (rule 3 makes the reason the audit trail), and every other field of `item` (owner, scope, class, status, confidence, validity, grants, lineage, version). A commitment is a hash of the part with a per-event random salt. The side table keeps, per event, the chain hash, the commitments and, until an erasure, the salts. The skeleton holds no content.
   - **The list cannot drift from the code.** A test redacts a generated event exactly as offboarding does and asserts its skeleton hash is unchanged, and asserts that any other single-field edit changes it. A new redaction in `offboard.ts` that the skeleton does not know fails that test.
3. **Erasure deletes the salts, and only a chained erasure counts.** When offboarding redacts an event it deletes that event's salts. The commitments stay, the chain still verifies, and without its salt a commitment reveals nothing about a low-entropy value.
   - **The manifest.** Each offboarding adds one record to the chain, with its erase events (`engram/offboard/erase`, one per erased item): the sorted sequence numbers of every event it redacted, item events and lint events alike. A lint event about another item, redacted because its evidence named an erased id or hash, is in the manifest too.
   - **The verifier's rule.** While an event has its salts, each commitment is recomputed from the event and must match. An event with no salts verifies as erased only when its sequence number is in a chained manifest and its redacted parts hold the redaction marker. A missing salt or a blanked part with no manifest entry is reported as tampering, so a redaction cannot be used to hide an edit.
4. **One canonical form.** A single function serialises the skeleton for the writer and the verifier: UTC timestamps at fixed precision, every number in one fixed textual form, keys in a fixed order, RFC 6962's leaf and node prefixes for domain separation.
5. **Anchors.** Each log has a genesis record. A meta row holds the head hash and the event count, so truncating the tail is detected. (Amended 2026-11-21 by card E1.6's review fix pass, finding E1.6-7: the meta row detects a truncated tail only when the row is left stale, since it sits in the same database. Anyone with database access who also rewrites the row, or the whole chain, is detected only by a checkpoint held outside the database; without one the verdict is UNSIGNED, never OK. See the amendments below.)
6. **Where the chain starts.** After the migrations that rewrote bodies in place, with a backfill checkpoint that records the sequence number it starts at. Events before it are stated as unchained.
7. **Signed checkpoints.** A checkpoint is the head hash, the count and a time, signed by a function injected at the boundary. Core holds no key. The CLI signs with an Ed25519 key the operator holds, and an unsigned checkpoint verifies as UNSIGNED, a verdict of its own.
8. **A new invariant.** In the always-on file: over random operations including an offboarding, an injected edit, deletion, reorder or tail truncation is detected, on SQLite and on Postgres.
9. **Independent of key destruction.** Erasure by destroying a per-person key (the research's plans R-083 to R-089) is a separate later decision and builds on this chain.

## Amendments

- **2026-11-21, card E1.6 review fix pass (the lead's decisions on findings E1.6-1, E1.6-4 and E1.6-10).**
  - Decision 5's "is detected" holds only for a stale head row (E1.6-7). The verifier and `engram log verify --help` say plainly what cannot be detected.
  - The verdict (decision 7): OK only when a signed checkpoint, verified under the pinned public key, covers the whole chain. UNSIGNED for anything less: no checkpoint, no key pinned, no signature that counts, or entries after the latest signed checkpoint. FAILED when a check fails. A checkpoint is signed only after the whole log verifies, under the signer's own key and every checkpoint the operator holds.
  - Chain links take a domain-separation prefix of their own, 0x02, distinct from RFC 6962's 0x00 leaf and 0x01 interior node, so no chain hash is a Merkle node; the checkpoint's RFC 6962 root is unchanged.
  - Decision 3's manifest also lists its erase events, and must: a manifest naming a redacted event names an erase event, and every item event it names is about an item one of its erase events erased.
  - The chain is kept by the shared opener (`openWorkspace().open()` in packages/server), so every surface chains its events; the card was widened to packages/server for this.
  - Card E8.12's `event_attestations` rows are outside the chain; an edited attestation verifies clean until a later card adds their digest to each event's chain record.
- **2026-11-28, card E1.9 (second absorb plan; for the lead's acceptance).** Builds on ADR 0042 decision 8 (the attestation side table) and changes nothing it decided.
  - Accepted by the lead on 2026-12-01 ("Accept them all"; `docs/tasks/lead-decisions.md`, "The lead's answers, 2026-12-01", card ADRC's questions; `docs/log/2026-12-01-adrc-decision-lead-accepts-amendments.md`).
  - Chain version 2. Each event's attestation row, written by the attesting handle in the statement call that appends the event, is digested (SHA-256 under the tag `engram.attestation.v1` over the row in canonical form) into that event's chain entry, beside its commitments, under the key `attestation`, in the same transaction. An event with no row carries no such key, and its record is version 1's.
  - A new chain's genesis says version 2. A chain begun under version 1 still verifies as it is: the first event a keeping handle appends to it is preceded by one `version` entry (`{"kind":"version","version":2}`), and attestations are chained from there on. Rows of events chained under version 1, or before the chain began, are counted as uncovered and named in a note; nothing vouches for them.
  - The verifier reads both versions: a version entry must raise the version by exactly one, to one it knows; a digest under version 1 fails the links. A new check, `attestations`, after `commitments`, fails on a row edited, deleted, added after its event was chained, or naming no event in the log.
  - The pi extension keeps the chain of a log that already has one on the handle it is given (E1.6's finding on unkept writers); a log with no chain, as a research run's, begins none.
  - What it cannot detect is unchanged: rewriting the genesis to version 1 and recomputing every link is a whole-chain rewrite, caught only by a checkpoint held outside the database.

## Alternatives considered

- **Hash the full event body.** Simple, and it makes erasure impossible or makes every erasure look like tampering.
- **A redaction record in the chain** (a digest-only chain where a redaction appends a record saying so). Workable, and it leaves the erased content's digest in place, which for a short value is guessable. Salted commitments close that.
- **An external transparency log or witness.** The strongest evidence, and it needs a service and a network. It can be added on top of signed checkpoints later.
- **Do nothing and state the limit.** Honest, and it leaves "every decision is logged" resting on an editable table.

## Consequences

- Card E1.6 implements this in the week the plan gives it (W14), after Gate C.
- A write costs one more hash and one more row, inside the transaction card E2.6 already serialises.
- Key custody is the operator's problem and the documentation says so. A signature proves the holder of the key saw that head, not that the log is true.
- The skeleton is defined against today's `offboard.ts`. A later change to what offboarding redacts changes this ADR's list in the same pull request, and the drift test fails until it does.
- An operator with database access and the signing key can still rewrite history. The chain raises the cost and makes it detectable to anyone holding an earlier checkpoint.
- Backups and exports record the head hash they were taken at.

## Sources

- `docs/research/absorb/10-eventlog-storage.md` and `docs/research/absorb/19-github-scout.md` (the chain designs read at source level).
- ADR 0003; ADR 0010 and its amendments from card E2.6; `packages/core/src/plane/offboard.ts`.
- RFC 6962 (Certificate Transparency); C2SP tlog-checkpoint.
- `docs/tasks/lead-decisions.md`, item 49, and item 38 of 2026-11-20 (what an offboarding keeps).

## Amendment (2026-12-01, card ADRC): the one rewrite, against ADR 0010

ADR 0010's amendment of card E9.7 says "The redaction is the one rewrite of the append-only log (ADR 0003)", and ADR 0051 repeats it. Decision 6 of this ADR names "the migrations that rewrote bodies in place": migration 4 (schema version 1, ADR 0025's amendment accepted on 2026-11-19) filled in the ids of every older read event (`packages/core/src/db/migrate.ts`). Both hold, read so: once the plane runs, the redaction is the one rewrite of an event; a migration that rewrote bodies predates the chain on every log (decision 6) and was a schema change under rule 5, never a run-time operation. Recorded by card ADRC (`docs/decisions/consistency.md`, pair E8); nothing new is decided.

## Amendment (2026-12-03, card E1.6c): OK needs a checkpoint kept outside the log

Amendment of 2026-12-03, proposed by card E1.6c; accepted on 2026-12-03 by the orchestrating session under the lead's delegation after the card's review and fix pass (`docs/log/2026-12-03-orch-e1-6c-decision-accept-amendment.md`); the lead may overturn it. It narrows the verdict of the amendment of 2026-11-21 (decision 7) and builds on decision 5's amendment (E1.6-7); it changes nothing else this ADR, ADR 0042 or card E1.9's amendment decided.

- **The finding.** Finding RDV-2 (`docs/log/2026-12-02-rdv-finding-log-verify-ok-after-cut.md`): under a pinned key, a log cut back to a signed checkpoint still stored in it, the later stored checkpoints dropped and the head row reset, passes every check and verified OK. A stored checkpoint sits in the same database as the chain, so it is no defence against the cut decision 5's amendment names; only a checkpoint held outside detects it. The amendment of 2026-11-21 said the verdict is then UNSIGNED, never OK; the code did not do that.
- **The verdict.** OK only when a checkpoint the caller supplies from outside the log (`held`; the CLI's `--checkpoint`), signed and verified under the pinned public key, covers the whole chain. UNSIGNED for anything less, now including a signed checkpoint stored in the log at the head with no held one at the head; a note names the reason (a tail cut back to a checkpoint stored in the log cannot be detected without one kept outside it). FAILED when a check fails. Exit codes stay 0, 1 and 3. Stored checkpoints are still checked, and still make a cut behind them or a rewrite of what they cover FAILED.
- **Callers.** A caller that needs only an intact chain reads the report's first broken link, not the verdict: the erasure's precheck (`engram erase --receipt`), the erasure receipt's issue and check (card E9.14), the audit report's export and check (card E9.15) and `writeCheckpoint`. Each already did; none changes. The fault injection (card X18) records the verdict of a check with no key pinned, which is FAILED or UNSIGNED under either rule. The receipt and the audit report each carry their own signed head, which is their outside anchor.
- **What it still cannot detect.** The events after the latest checkpoint kept outside: the verdict for them is UNSIGNED, never OK. Nor where the held checkpoint came from: `log checkpoint --out` writes the same note, key and signature it stores, so a stored checkpoint copied out of the database after a cut and given as held makes OK. OK is therefore only as good as the held checkpoint's provenance: it must be the latest one the operator kept, where no one with database access can write (review finding E1.6c-1; pinned by a test in `attacks.test.ts`).
- **What the operator does after UNSIGNED.** Give the latest checkpoint kept outside to `log checkpoint --checkpoint` before signing a new one; `writeCheckpoint` refuses a log cut or rewritten behind it. A checkpoint signed at the head alone vouches for the log as it is now, cut or not, so the verifier's notes never advise it (review finding E1.6c-2).

## Amendment (2026-12-06, card TW34): a token's `act` claim in the attestation digest

ADR 0042's amendment of 2026-12-06 adds a nullable `act` column to `event_attestations` (migration 11). The record an attestation's digest covers (`attestationRecord`, tag `engram.attestation.v1`) includes `act` as a key only when it is not null. A row with none, and every row chained before the column existed, therefore digests byte for byte as before; no chain version moves, and a chain begun earlier verifies as it is. An edited, added or removed `act` fails the `attestations` check like any other column. A log before migration 11 has no such column and is read as rows without one.

## Amendment (2026-12-21, card GV3's review): the projection is not chained, and is verified by rebuilding it

Amendment of 2026-12-21, from the review of card GV3 (finding 5); accepted, 2026-12-21, by the orchestrating session under the lead's instruction of 2026-12-03 and the lead's words of 2026-12-13; the lead may overturn it. It changes nothing this ADR decided about the chain.

- **The limit.** The chain covers the events and their attestations. It does not cover the projection a decision reads: the items table, and card GV3's columns and side tables (`item_grants`, `item_counts`, `read_counts`, `projection_head`, with its `max_ts`, its `withheld` flag and its item count, and each item's `retired_by` and content digest). More decision inputs come from those tables since card GV3: clearing `withheld` makes a read skip every withhold, a forged grant row widens a reach, a changed count moves a read's out-of-reach clause. Someone with write access to the database can change any of them, and `engram log verify` does not see it.
- **The check.** `engram log verify --projection` (the MCP tool `engram_log_verify` with `projection`) rebuilds the projection from the events, which the chain covers, into a temporary SQLite copy with the one projection rule (`rebuild()`), and compares it with the stored one row by row, naming the first difference (table, row, column), never a content; exit 0 OK, 1 DIFFERS; read only. A stored digest is checked under the log's first digest key where the handle opens it, else counted unchecked; a missing digest is no difference.
- **What it does not give.** It proves the projection is what the events say, at the moment it runs; it does not prove the events themselves, which is the chain's check, nor that no decision was made from a tampered projection before it ran. A verifier who distrusts the projection runs both.

## Amendment (2026-12-23, card GV9): the label is a committed part

Amendment of 2026-12-23, from card GV9 and the second review of its branch (`gv9-round4`); accepted, 2026-12-23, by the orchestrating session under the lead's instruction of 2026-12-03 and the lead's words of 2026-12-13; the lead may overturn it. ADR 0002's amendment of card GV9 adds an item's `sensitivity` and `category`; an offboarding now erases both (`redacted` in `packages/core/src/log/redact.ts`), so decision 2's list of committed parts grows by two.

- **Committed only when held.** `committedParts` (`packages/core/src/log/chain.ts`, `LABEL_PARTS`) commits each label part under the event's salt only when the item holds it. An unlabelled event's commitments and skeleton are byte for byte what they were, and no chain version moves, since no labelled event predates the card.
- **Erasure.** Redaction drops both parts; the commitments stay in the entry and the salts are deleted with the rest, as decision 3 says.
- **The verifier.** The `links` check accepts a label part the entry names that an erased body no longer holds; the `commitments` check then accepts the event only as decision 3 does, with its sequence number in a chained manifest and its redacted parts holding the marker. A label removed or changed without an erasure fails `commitments`, a label added to an unlabelled event fails `links`, and stripping the label commitments from an entry changes its leaf.
- **Older binaries.** A verifier built before card GV9 does not know the label parts, so it reports a log holding labelled events FAILED at `links`, not an unknown version. It cannot parse a version 2 item either, so it is refused a version 2 log in any case.
- **Shred.** The label is committed, not sealed: ADR 0051's amendment of 2026-12-23 states what that leaves in copies taken before an erasure.