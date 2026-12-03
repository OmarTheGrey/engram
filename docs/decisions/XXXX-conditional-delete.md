# ADR XXXX: A conditional delete in the adapter contract; adoption's purge deletes only the bytes it refused

Status: proposed, 2026-12-03
Deciders: drafted by card CDEL; for acceptance under the lead's delegation
Supersedes: nothing. It builds on ADR 0013 (the adapter contract with capability flags, the conformance suite) and ADR 0010 with card ERASE-RES's amendments of 2026-12-01 and 2026-12-02 (adoption purges a record an erasure left under an erased id; the purge re-reads before its delete), and on ADR 0051 (the sealing wrappers). It amends ADR 0013 (one optional method, one capability) and replaces, for a store that has the method, the re-read of ADR 0010's fix-pass bullet of 2026-12-02; both carry a dated amendment naming this ADR.

## Context

Since card ERASE-RES, adoption deletes a record an erasure left under an erased id. A store deletes nothing conditionally, so the purge reads the record again just before its delete and writes back a version another handle adopted meanwhile. Two windows remain, each two store calls long (the verification's probes P1 and P2, `docs/log/2026-12-02-erase-res-decision-put-back-window.md`): an edit the person makes between the re-read and the delete is deleted with no event naming it, and an edit another handle lists before the delete and adopts after the write-back's check is adopted, gone from the store, and retracted by the next adoption. The backlog row "A conditional delete in the adapter contract" asked to close them in the contract and the conformance suite.

Several shapes were open: a method or only a capability flag; an expectation passed as the item, as a digest, or as a store-native version token; whether a store that cannot compare and delete in one step offers the method at all; whether the purge still re-reads; and what a wrapper (the sealing wrappers, Letta's deferred opener) does.

## Decision

1. **One optional method, one required capability.** `Adapter.deleteIf?(ref, expected): Promise<"deleted" | "changed" | "absent">` removes the record under `ref` only while it is still the record whose digest is `expected`; "changed" keeps it, "absent" means there was none. It refuses a foreign ref and throws a NotDeletableError where `delete` would, before comparing. `Capabilities.atomic_conditional_delete` says whether the compare and the removal are one step against every writer the store serialises. A store with no method falls back to the re-read (decision 4).
2. **The expectation is a digest of the item, defined once in core.** `recordDigest(item)` is `sha256:` over the canonical JSON (keys sorted at every depth) of the item as the adapter's `read` returns it, store_ref included. It hashes the item, never the store's bytes, so two encodings of one item are one record, and every adapter computes it alike. A store-native token (an ETag, a git blob id) would need a new field on every read; the item digest needs none and is what adoption already judges.
3. **Per store, as atomic as the store allows.**
   - The fake: one synchronous step in memory; atomic.
   - Files: under the folder lock, as every write and delete; then the file is moved aside by one atomic rename to a tombstone (`.<key>.<pid>.<n>.engram-del`) and exactly the bytes moved are judged; a match is unlinked, anything else is linked back, never over a file written at the path since. A writer that ignores the lock (Claude Code's file tools, an editor) and replaces or recreates the file after the rename keeps its file. Atomic, with one named remainder: a writer that opened the file before the rename and writes into it in place after its bytes were read. A tombstone a stopped process left is put back by the next instance's first locked call.
   - Letta: the same rename aside under its lock, then the removal committed with the index in one commit, as a delete's; a refused commit puts the file back. Atomic, with the same remainder; a writer that recreates the file after the rename has its bytes committed in place of the removal.
   - mcp-memory: the compare and the rewrite under the lock the MCP memory server takes for its own writes. Atomic against the server and every Engram writer; a hand edit of the file that takes no lock is lost there, as under every write.
   - Mem0: no conditional delete of its own, so Mem0's get, a compare, then Mem0's delete, serialised with the adapter instance's own writes. Not atomic: another client of the same Mem0 store that updates the memory between the get and the delete loses that update.
   - The sealing wrappers: the expectation is the digest of the opened record; the wrapper reads the sealed record, checks that it opens to the expected one, and passes the inner store the digest of the sealed record, so the inner store's compare judges the sealed bytes. The capability is the inner store's. Letta's deferred opener passes the method through.
   - The simulation store and the server's store-less workspace: no method, capability false.
4. **The purge uses it where it exists.** With `deleteIf`, the purge does not read again: the check under the log's lock covers the log (the item changed, an erasure of its scope begun, the plane holding the id or the ref again), and `deleteIf` with the digest of the record the refusal judged (the listed one) covers the store. "changed" leaves the record to the next adoption (counted under `deferred`), "absent" counts as deleted. Without it, ERASE-RES's re-read, delete and write-back run as before. The write-back after a delete stays on both paths: with a conditional delete it matters only if the record came back to the refused bytes after another handle adopted a change.
5. **The conformance suite holds every adapter to it**, never one marked adapter-specific: a claim of atomicity has the method; an unchanged record is deleted and its neighbour stays; a record is deleted by the digest of the item as `list` returns it (the plane passes the listed one); a changed record is kept and reported; an absent one is reported; a foreign ref is refused and deletes nothing; a conditional delete racing a write of a new version never loses that version, in either order. The meta-test's broken adapters fail them (one deletes whatever the digest, one says it deleted and keeps, one compares and deletes in two steps, one follows a foreign ref, one claims atomicity without the method).
6. **The window that remains is named where a reader of a result meets it.** An erasure receipt states, per store, a `conditional_delete` of "best-effort" or "none" when the store's purge is not one step, with a limit naming the window; an atomic store gets neither, so every receipt issued before this ADR recomputes unchanged. The residue check's configs name it in their limits.
7. **A wrapper that changes `delete` changes `deleteIf` alike, or drops it.** One that inherits the inner store's `deleteIf` while changing `delete` (a fault double, a moved-folder view) bypasses its own change. Every such wrapper in the repository does so (the residue check's, the test doubles').
8. **The Quint model's purge is conditional too.** `adoptPurge` deletes only while the store holds the record `adoptOne` refused (the listing's), and `purgeKeepsEditTest` pins an outside edit made between them: it is kept, and the next adoption refuses it in its turn.

## Alternatives considered

- **A capability flag only, the purge choosing its own compare.** The compare then stays two store calls apart in core, which is the window this ADR closes.
- **The item as the expectation.** It works in process, but a store that compares remotely would ship the whole item, and two adapters could compare it differently (key order, a derived field); one digest defined in core leaves nothing to compare differently.
- **A predicate run under the store's lock.** Core code would run inside an adapter's lock, and no remote store can run it.
- **A conditional write (compare-and-swap) instead.** It would serve the stale writer's settle too, but every write path would change; out of scope here, as the card says.
- **Mem0 without the method.** Its purge would then fall back to the re-read, a wider window than its own get and delete; best effort is strictly narrower, and the capability says it is not atomic.

## Consequences

The two windows of probes P1 and P2 are closed on the files, Letta and mcp-memory stores and in the fake, and narrowed to Mem0's own two calls there. Each adapter, wrapper and test double that overrides `delete` carries one more method. Offboarding's deletes and the sweep stay unconditional (their races are the sweep's put-back and the settle, ADR 0010). Nothing registered changes: no preset, condition or config reads the method; the residue rows move only by the limit sentence their configs add.

## Sources

- Backlog rows "A conditional delete in the adapter contract" and "The purge's re-read in the Quint model" (`docs/tasks/backlog.md`).
- `docs/log/2026-12-02-erase-res-decision-put-back-window.md`, `docs/log/2026-12-02-erase-res-failure-trace-replay-read.md`.
- ADR 0010's amendments of card ERASE-RES; ADR 0013 and its amendments; ADR 0051.
- Card CDEL (`docs/tasks/CDEL.md`) and its log entries `docs/log/2026-12-03-cdel-*`.
