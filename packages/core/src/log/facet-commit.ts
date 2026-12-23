// The facet commitments an offboarding records (the review of card GV49's
// fix pass, its blocking finding). A facet withhold (card TW11, ADR 0069)
// keeps an item from every reader but its person by the item's content
// (policy/withhold.ts covers), which an offboarding then redacts in every
// earlier copy of the log. A viewer's audit report counted by rule 3
// (audit/report.ts) is recounted with the withholds as they stood at its
// head, so once the person is offboarded the recount can no longer tell which
// of her items a facet held. The report must not carry that itself: its
// viewer holds it, and a list naming what is kept from the viewer tells it how
// many items are, and lets it test any id it knows.
//
// So the log keeps it. Before it redacts an erased item's copies, the
// offboarding commits, for each copy (each event that carried a version of
// the item), to the facet that version held, or to none: an HMAC-SHA256
// under the log's first digest key (crypto/digest-key.ts) of a tag, the
// item's id, the copy's seq and the facet's name. The commitments go in the
// item's erase event, which the chain covers, as `<clause> <key id> (<seq>:
// <hex>, ...)`. Only a holder of the key (the operator, on the machine) can
// test one; a reader of the event learns how many copies the item had, which
// the log states already, and that its person once set a facet withhold. Only
// an erased item its person owned in her own person scope (the only kind a
// facet row covers), and only when she ever set a facet withhold, so every
// other erasure's reason is as before. A log that keeps no digest key, or a
// handle that cannot open it, records none: a keyless hash would let any
// reader of the event test which facet the erased item held, which is the
// erased content; the recount then says it cannot judge.
import { createHmac } from "node:crypto";
import { type DigestKey, keepsDigestKey, projectionKey } from "../crypto/digest-key.ts";
import { openEvent } from "../crypto/sealed.ts";
import type { Db } from "../db/db.ts";
import { facetOfContent, rowOfSetEvent } from "../policy/withhold.ts";
import type { MemoryEvent, MemoryItem } from "../schema.ts";

/** The words an erase event's commitments follow, then the key's id and the list in parentheses. */
export const FACET_COMMIT_CLAUSE = "facets committed under digest key";

const TAG = "engram.offboard.facet.v1";

/** The commitment of item `itemId`'s copy at `seq` to `facet` ("" for none), under `key`. */
function commitment(key: DigestKey, itemId: string, seq: number, facet: string): string {
  return createHmac("sha256", key.key)
    .update(`${TAG}\u0000${itemId}\u0000${seq}\u0000${facet}`)
    .digest("hex");
}

/** Whether `person` ever set a facet withhold: an allowed set of theirs naming a facet. */
function everWithheldFacet(db: Db, person: string): boolean {
  return db
    .prepare("SELECT body FROM events WHERE actor = ? AND op = 'gate' AND decision = 'allow'")
    .all(person)
    .some((r) => {
      const e = openEvent(db, JSON.parse(String(r.body)) as MemoryEvent);
      const row = rowOfSetEvent(e);
      return row !== undefined && row.target === "facet" && row.person === person;
    });
}

/** What an offboarding commits with: each copy added before it is redacted, then each item's clause. */
export interface FacetCommitter {
  add(item: MemoryItem, seq: number): void;
  /** The clause item `itemId`'s erase event carries, from "; ", or "" for none. */
  clause(itemId: string): string;
}

/**
 * The committer of an offboarding of `person`, or undefined when it records
 * none: she never set a facet withhold, or the log keeps no digest key, or
 * this handle cannot open its first one.
 */
export function facetCommitter(db: Db, person: string): FacetCommitter | undefined {
  if (!keepsDigestKey(db)) return undefined;
  const first = db.prepare("SELECT id FROM digest_keys ORDER BY pos LIMIT 1").get();
  const key = first === undefined ? undefined : projectionKey(db, String(first.id));
  if (key === undefined || !everWithheldFacet(db, person)) return undefined;
  const made = new Map<string, string[]>();
  return {
    add(item, seq) {
      // A facet row covers only its person's own items in her person scope.
      if (item.scope !== person || item.owner !== person) return;
      const facet = facetOfContent(item.content) ?? "";
      made.set(item.id, [
        ...(made.get(item.id) ?? []),
        `${seq}:${commitment(key, item.id, seq, facet)}`,
      ]);
    },
    clause(itemId) {
      const list = made.get(itemId);
      return list === undefined ? "" : `; ${FACET_COMMIT_CLAUSE} ${key.id} (${list.join(", ")})`;
    },
  };
}

const CLAUSE = new RegExp(`${FACET_COMMIT_CLAUSE} ([0-9a-f]{8}) \\(([0-9a-f:, ]*)\\)`);

/** The commitments of one erased item, as its erase event records them. */
interface Committed {
  key: string;
  bySeq: Map<number, string>;
}

/**
 * The facet commitments the erase events after `afterSeq` record, for a
 * recount of the log as it stood at `afterSeq` (audit/report.ts): `held`
 * says whether item `id`'s copy at `seq` held `facet`, or undefined when no
 * commitment of it is recorded or this handle cannot open its key.
 */
export function readFacetCommitments(
  db: Db,
  afterSeq: number,
  parse: (body: unknown) => MemoryEvent,
): (id: string, seq: number, facet: string) => boolean | undefined {
  const byItem = new Map<string, Committed>();
  for (const row of db
    .prepare("SELECT body FROM events WHERE seq > ? AND op = 'retire' ORDER BY seq")
    .all(afterSeq)) {
    const e = parse(row.body);
    if (e.item_id === null || e.decision !== "allow") continue;
    const m = CLAUSE.exec(e.reason);
    if (m === null) continue;
    const bySeq = new Map<number, string>();
    for (const entry of (m[2] as string).split(", ")) {
      const [seq, hex] = entry.split(":");
      if (seq !== undefined && hex !== undefined && /^\d+$/.test(seq)) bySeq.set(Number(seq), hex);
    }
    byItem.set(e.item_id, { key: m[1] as string, bySeq });
  }
  const keys = new Map<string, DigestKey | undefined>();
  return (id, seq, facet) => {
    const c = byItem.get(id);
    const hex = c?.bySeq.get(seq);
    if (c === undefined || hex === undefined) return undefined;
    if (!keys.has(c.key)) keys.set(c.key, projectionKey(db, c.key));
    const key = keys.get(c.key);
    return key === undefined ? undefined : commitment(key, id, seq, facet) === hex;
  };
}
