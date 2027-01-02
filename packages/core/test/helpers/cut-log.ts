// A log to cut (card GV59g), the same bytes each time it is made: reads of every
// kind a rollup keeps or moves, with explanation rows small, wide and odd, and
// items whose words the text index holds. What a cut writes of it can then be
// held to what the code before wrote.
import { createHash } from "node:crypto";
import type { Db } from "../../src/db/db.ts";
import { migrate } from "../../src/db/migrate.ts";
import { appendEvent } from "../../src/events.ts";
import { keepChain } from "../../src/log/chain.ts";
import { decompressCut } from "../../src/log/cut.ts";
import { type CutOptions, rollupReads } from "../../src/log/rollup.ts";
import { sealSegment } from "../../src/log/segment.ts";
import { formatReadReason } from "../../src/plane/read-reason.ts";
import type { Policy } from "../../src/schema.ts";
import { AT, id, item, testPolicy } from "../unit/plane/helpers.ts";
import { ed25519Check, fixedSigner, seededKeeper } from "./chain.ts";

const DANA = "person:dana";
const counts = (returned: number) => ({
  ...{ returned, candidates: returned, filtered: 0, outside_validity: 0, not_active: 0 },
  ...{ expired: 0, excluded: 0, out_of_reach: 0 },
});

/** A read event's reason, by its place: most say their counts, some more. */
function reasonOf(n: number, returned: number): string {
  const c = counts(returned);
  if (n % 41 === 7) return formatReadReason(c, undefined, undefined, undefined, "person:omar");
  if (n % 41 === 11) return formatReadReason(c, undefined, id(3));
  if (n % 41 === 17) return formatReadReason(c, AT);
  if (n % 41 === 23) return `exported ${returned} items`;
  return formatReadReason(c);
}

/** The text of an explanation row: a grant used now and then, and text that escapes, or spells the key another way. */
function explained(n: number, rank: number, wide: number): string {
  const grants = (n + rank) % 53 === 5 ? [{ to: DANA, mode: "read" }] : [];
  const note =
    n % 7 === 0 ? `says "grants_used":[1], "é" \u0007 and 𝒳` : `item ${rank} of read ${n}`;
  const body = JSON.stringify({
    ...{ item_id: id(rank + 1), score: 1 / (rank + 1), components: { "term:freeze": 0.5 } },
    ...{ grants_used: grants, note, pad: "x".repeat(n % 97 === 50 ? wide : 20) },
  });
  // A key written twice, the second time with an escape: a reader of JSON takes the last.
  return n % 67 === 30
    ? body.replace('"grants_used":[]', `"grants_used":[],"\\u0067rants_used":[{"to":"${DANA}"}]`)
    : body;
}

export interface CutLogOptions {
  items?: number;
  reads?: number;
  /** The characters of a wide explanation row's text. */
  wide?: number;
}

/** Fills `db`, a new database, and keeps its chain. */
export function cutLog(db: Db, options: CutLogOptions = {}): void {
  const { items = 40, reads = 300, wide = 1_500_000 } = options;
  migrate(db);
  keepChain(db, seededKeeper(59));
  const explain = db.prepare(
    "INSERT INTO explanations (read_id, rank, item_id, body) VALUES (?, ?, ?, ?)",
  );
  const common = { ts: AT, actor: DANA, decision: "allow" as const, schema_version: 1 as const };
  db.transaction(() => {
    for (let n = 0; n < items; n++) {
      const body = item(n + 1, {
        scope: "team:core",
        content: `The freeze of week ${n % 13} holds service ${n % 5}, note n${n}.`,
      });
      appendEvent(db, {
        ...common,
        ...{ id: id(1_000 + n), op: "write", item_id: body.id, scope_from: null },
        ...{ scope_to: body.scope, reason: "written", policy_id: "engram/write/allow", item: body },
      });
    }
    for (let n = 0; n < reads; n++) {
      const returned = n % 6;
      const read = id(100_000 + n);
      appendEvent(db, {
        ...common,
        ...{ id: read, op: "read", item_id: null, scope_from: null, scope_to: null },
        ...{ reason: reasonOf(n, returned), policy_id: "engram/read/matrix" },
        item_ids: Array.from({ length: returned }, (_, k) => id(k + 1)),
      });
      for (let rank = 0; rank < returned; rank++)
        explain.run(read, rank, id(rank + 1), explained(n, rank, wide));
    }
  });
}

/** What a cut is given, and the files it wrote, each by its name and the length and sha256 of its text. */
export function cutting() {
  const files: string[] = [];
  const options: CutOptions = {
    at: AT,
    signer: fixedSigner(),
    verify: ed25519Check,
    write: (name, bytes) => {
      const { text } = decompressCut(bytes);
      files.push(`${name} ${text.length} ${createHash("sha256").update(text).digest("hex")}`);
    },
  };
  return { files, options };
}

export const shredPolicy = (): Policy =>
  ({ ...testPolicy({}), erasure: { mode: "shred" } }) as Policy;

/**
 * The files of a rollup of `db` and of a seal after it, each in several parts.
 * No projection is saved with them, whose digest each backend and each
 * migration of the projection moves.
 */
export function cutBoth(db: Db): string[] {
  const { files, options } = cutting();
  const both = { ...options, maxSnapshotChars: 1 };
  rollupReads(db, { ...both, limits: { events: 120 } });
  sealSegment(db, { ...both, policy: shredPolicy(), limits: { events: 200 } });
  return files;
}
