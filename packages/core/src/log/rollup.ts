// The read-event rollup (card GV18, ADR 0038's amendment of 2026-12-23;
// ADR 0072 decision 13 as ADR 0073 decision 11 refines it), under any
// erasure mode. At team scale reads outnumber writes, and a read event and
// its explanation rows hold no item content (ids, counts, scores and the
// rule), so no erasure ever rewrites them: they can leave the live tables
// under redaction too.
//
// What it moves. The read events of the next seq range (from where the last
// rollup ended to the head, or `through`), each with its explanation rows,
// into one compressed file (log/cut.ts) sealed by a signed checkpoint, and
// leaves in the events table a stub per event (log/chain.ts stubOf): the
// body with its reason swapped for a line naming the rollup and its chain
// leaf, every other field kept, its returned ids included. So the columns,
// the time, the rule and the read_counts table a budget, retention, the audit
// report's recount or the projection's rebuild reads (card GV3) are the same
// after it as before, and the chain still verifies across the range. The
// counts the reason itself records (returned of candidates, filtered and why)
// are not: they are read from the file.
//
// What it keeps live. A read whose reason names whom it asked (an ask of a
// twin, card TW13), and a read an explanation row of which shows a grant
// used: those are the owner's record of what was told to whom (card TW14,
// visible.ts readShownToOwner) and a twin's answer's evidence (card TW17),
// which read the reason and the rows. And a read whose reason says more than
// its counts (namesMore, GV18's review, finding 1): an export, a scope
// listing, a read judged at another validity time, a read by id, an agent's
// act for its person, which the dogfood report, the Knowledge lineage, the
// subject access report and the notices read from the stored reason. Every
// other read's reason and rows are then read from the file alone;
// Plane.explain answers none for it, and rolledUpRead names its file.
//
// What it refuses. A broken log (the chain verifies first, under the
// signer's key pinned, as `log checkpoint` requires); a range holding a
// moved event redaction would rewrite (one with an item or a lint's
// evidence; a read event never does, checked against log/redact.ts's parts);
// a read too large for any file; a handle that keeps no chain. Taken in one
// transaction, under the log's lock, so a cut during a write never splits an
// event from its attestation; the file is written inside it, so a write that
// fails leaves the log as it was, and the chain is walked again before the
// commit.
//
// A long range (card GV68). One file holds at most CUT_LIMITS.events read
// events and CUT_LIMITS.chars characters, so a range of more is rolled up in
// as many files as it takes, each a rollup of its own in a transaction of its
// own (log/run.ts, which says what each verifies). A part ends just before the
// first read event it has no room for, and reads the log a page at a time, so
// what a rollup holds in memory is one file's rows, not its range's.
import type { Db, Row } from "../db/db.ts";
import { pageOf } from "../db/pages.ts";
import { rowsByKeySql, rowsBySeqSql } from "../db/values.ts";
import { parseReadReason, readAskedOf, readByIdTarget, readValidAt } from "../plane/read-reason.ts";
import { countStubbed } from "../plane/timeline-table.ts";
import { clauseIn } from "../policy/person-acts.ts";
import { passOver } from "../progress.ts";
import type { MemoryEvent } from "../schema.ts";
import {
  chainCanonical,
  committedParts,
  leafHash,
  type RollupBoundary,
  readHead,
  skeletonHash,
  stubMark,
  stubOf,
} from "./chain.ts";
import {
  CUT_FILE_VERSION,
  encodeRollupFile,
  explanationTexts,
  fileCheckpoint,
  JsonList,
  ROLLUP_FORMAT,
  type RollupFile,
} from "./cut.ts";
import { TreeBuilder } from "./merkle.ts";
import {
  CUT_FRAME_CHARS,
  CUT_RULES,
  type CutContext,
  type CutLimits,
  type CutOptions,
  type CutPart,
  CutRefused,
  type CutResult,
  type CutRun,
  cutFileName,
  cutRun,
  lastCutEnd,
  limitsOf,
  projectionAtCut,
  rangeChanged,
  SAVED_WITH_LAST,
  sealCut,
  sha256Hex,
} from "./run.ts";
import { snapshotDigest, storeSnapshot } from "./snapshot.ts";

export {
  CUT_LIMITS,
  CUT_RULES,
  type CutLimits,
  type CutOptions,
  CutRefused,
  type CutResult,
  type CutRun,
  projectionAtCut,
  SAVED_WITH_LAST,
} from "./run.ts";

/** Read events a rollup reads at a time, with their explanation rows. */
const PAGE = 200;

/** Whether a read event holds a part an erasure would rewrite, which a rollup never moves. */
const holdsContent = (body: MemoryEvent) =>
  committedParts(body).size > 0 || body.item !== undefined;

const contentRefusal = (seq: number) =>
  new CutRefused(
    CUT_RULES.content,
    `read event ${seq} holds a part an erasure would rewrite (an item or a lint's evidence); a rollup moves only events that hold none, so nothing is rolled up`,
  );

/**
 * Rolls up the read events of the next seq range (see the module comment), in
 * as many files as it takes: the run's `cuts`. Returns a result with `n` null
 * and no cut, having written nothing, when the range holds no read event to
 * move.
 */
export function rollupReads(db: Db, options: CutOptions & { through?: number }): CutRun {
  const limits = limitsOf(options);
  // The head when the run began: what is appended meanwhile is the next run's.
  let end: number | undefined = options.through;
  let content: number | undefined;
  return cutRun(
    db,
    "rollup",
    options,
    () => {
      const from = (lastCutEnd(db, "rollup") ?? -1) + 1;
      const through = options.through ?? Number.MAX_SAFE_INTEGER;
      // Bytes first, which a row's header tells: no text has fewer bytes than
      // characters, so its characters are counted, by reading it, only where they may be too many.
      const big = db
        .prepare(
          `SELECT e.seq FROM events e WHERE e.op = 'read' AND e.seq >= ? AND e.seq <= ?
             AND CASE WHEN octet_length(e.body) + coalesce((SELECT sum(octet_length(x.body))
                 FROM explanations x WHERE x.read_id = e.id), 0) > ?
               THEN length(e.body) + coalesce((SELECT sum(length(x.body)) FROM explanations x
                 WHERE x.read_id = e.id), 0) ELSE 0 END > ? ORDER BY e.seq LIMIT 1`,
        )
        .get(from, through, limits.alone, limits.alone);
      if (big !== undefined) {
        const seq = Number(big.seq);
        throw new CutRefused(
          CUT_RULES.size,
          `read event ${seq} and its explanation rows hold more than the ${limits.alone} characters one file can take of one read, so nothing is rolled up; ${seq > from ? `roll up to seq ${seq - 1} (--through ${seq - 1}), which leaves it live` : "it is the next read to roll up, so it and what follows stay live"}`,
        );
      }
      return ({ seq, body }) => {
        if (content !== undefined || body.op !== "read" || seq < from || seq > through) return;
        if (stubMark(body) === null && holdsContent(body)) content = seq;
      };
    },
    (context, made) => {
      const from = context.walker.rollupFrom;
      const last = readHead(db)?.seq ?? -1;
      end ??= last;
      // No event since the last rollup: nothing to do, and nothing refused.
      const done = made > 0 || options.through === undefined;
      if (done && end < from) return { cut: nothing(from, end), more: false };
      if (!Number.isSafeInteger(end) || end < from || end > last)
        throw new CutRefused(
          CUT_RULES.range,
          end > last
            ? `seq ${end} is beyond the log's last chained event (${last}); nothing is rolled up`
            : `the next rollup begins at seq ${from}, after the last one; ${end < from ? `seq ${end} is before it, so ` : ""}there is nothing to roll up`,
        );
      if (content !== undefined) throw contentRefusal(content);
      return rollupPart(db, context, options, limits, from, end);
    },
  );
}

const nothing = (from: number, through: number): CutResult => ({
  kind: "rollup",
  n: null,
  file: null,
  sha256: null,
  bytes: 0,
  raw_bytes: 0,
  codec: null,
  events: 0,
  explanations: 0,
  kept: { asks: 0, granted: 0, named: 0 },
  from,
  through,
  checkpoint: null,
  snapshot: null,
  snapshot_skipped: null,
});

/** The live read events of a seq range with their explanation rows and chain entries, a page at a time. */
function* readsOf(db: Db, from: number, through: number) {
  // A page ends at a number of characters too, the explanation rows' among them (db/pages.ts).
  const sizes = db.prepare(
    `SELECT e.seq, octet_length(e.body) + coalesce((SELECT sum(octet_length(x.body))
       FROM explanations x WHERE x.read_id = e.id), 0) AS n
     FROM events e WHERE e.op = 'read' AND e.seq >= ? AND e.seq <= ? ORDER BY e.seq LIMIT ${PAGE}`,
  );
  const page = db.prepare(
    "SELECT seq, id, body FROM events WHERE op = 'read' AND seq >= ? AND seq <= ? ORDER BY seq",
  );
  const explain = db.prepare(
    rowsByKeySql(db, "explanations", { column: "read_id", type: "text" }, [
      "read_id",
      "rank",
      "item_id",
      "body",
    ]),
  );
  const chain = db.prepare(rowsBySeqSql(db, "chain", ["seq", "pos", "data"]));
  const told = passOver(db, "events gone over for the rollup", () => through + 1);
  for (let next = from; ; ) {
    const asked = sizes.all(next, through);
    if (asked.length === 0) return;
    const last = Number((asked[pageOf(asked.map((r) => Number(r.n))) - 1] as Row).seq);
    const live = page.all(next, last).map((r) => {
      const text = String(r.body);
      const body = JSON.parse(text) as MemoryEvent;
      // A verified log holds no stub past its last rollup's range.
      if (stubMark(body) !== null)
        throw new CutRefused(
          CUT_RULES.broken,
          `event ${Number(r.seq)} is a rolled-up read's stub in a range no rollup has covered: it was changed since the log was verified; nothing more is cut`,
        );
      return { seq: Number(r.seq), text, body };
    });
    const rows = new Map<string, RollupFile["explanations"]>();
    for (const x of explain.all(JSON.stringify(live.map((e) => String(e.body.id))))) {
      const id = String(x.read_id);
      const of = rows.get(id) ?? [];
      of.push({
        read_id: id,
        rank: Number(x.rank),
        item_id: String(x.item_id),
        body: String(x.body),
      });
      rows.set(id, of);
    }
    const entries = new Map<number, Row>(
      chain.all(JSON.stringify(live.map((e) => e.seq))).map((c) => [Number(c.seq), c]),
    );
    for (const e of live)
      yield {
        ...e,
        entry: entries.get(e.seq),
        rows: (rows.get(String(e.body.id)) ?? []).sort((a, b) => a.rank - b.rank),
      };
    next = last + 1;
    told(next);
  }
}

/** Whether an explanation row shows a grant used. */
const showsGrant = (row: { body: string }): boolean => {
  const g = (JSON.parse(row.body) as { grants_used?: unknown }).grants_used;
  return Array.isArray(g) && g.length > 0;
};

/** What the timeline's totals count of a read (card GV59d4), so a part keeps no whole event for them. */
const countable = (e: MemoryEvent) => ({
  ts: e.ts,
  op: e.op,
  decision: e.decision,
  policy_id: e.policy_id,
  actor: e.actor,
  reason: e.reason,
  item_ids: (e.item_ids ?? []).slice(0, 1),
});

/** One rollup of the range from `from`: to `end`, or as far as one file goes. */
function rollupPart(
  db: Db,
  context: CutContext,
  options: CutOptions,
  limits: CutLimits,
  from: number,
  end: number,
): CutPart {
  const { log, walker } = context;
  const n = walker.counts.rollups + 1;
  const kept = { asks: 0, granted: 0, named: 0 };
  // The file's rows as it holds them, and the chain positions of the first and last event.
  const events = new JsonList();
  const explanations = new JsonList();
  let ends: { first: number; last: number } | undefined;
  const leaves = new TreeBuilder();
  const stubs = new TreeBuilder();
  const rows = new TreeBuilder();
  const update = db.prepare("UPDATE events SET body = ? WHERE seq = ?");
  const stubbed: Parameters<typeof countStubbed>[1][number][] = [];
  const drop = db.prepare("DELETE FROM explanations WHERE read_id = ?");
  let chars = CUT_FRAME_CHARS;
  let through = end;
  let more = false;
  for (const e of readsOf(db, from, end)) {
    // What redaction rewrites (log/redact.ts, the chain's committed parts):
    // a moved event must hold none of it.
    if (holdsContent(e.body)) throw contentRefusal(e.seq);
    if (readAskedOf(e.body) !== null) {
      kept.asks++;
      continue;
    }
    if (namesMore(e.body)) {
      kept.named++;
      continue;
    }
    if (e.rows.some(showsGrant)) {
      kept.granted++;
      continue;
    }
    if (e.entry === undefined) throw new Error(`read event ${e.seq} is not chained`);
    const event = {
      seq: e.seq,
      pos: Number(e.entry.pos),
      data: String(e.entry.data),
      body: e.text,
    };
    const text = JSON.stringify(event);
    const texts = e.rows.map(explanationTexts);
    const size = texts.reduce((a, r) => a + r.text.length + 1, text.length + 1);
    // No room for this one: the file ends before it, and the next begins with it.
    if (events.length > 0 && (events.length >= limits.events || chars + size > limits.chars)) {
      through = e.seq - 1;
      more = true;
      break;
    }
    chars += size;
    const leaf = skeletonHash(e.body, JSON.parse(event.data) as Record<string, string>);
    const stub = stubOf(e.body, n, leaf);
    leaves.push(leaf);
    stubs.push(leafHash(chainCanonical(stub)));
    events.push(text);
    ends = { first: ends?.first ?? event.pos, last: event.pos };
    for (const x of texts) {
      rows.push(x.leaf);
      explanations.push(x.text);
    }
    update.run(JSON.stringify(stub), e.seq);
    stubbed.push({ seq: e.seq, before: countable(e.body), after: countable(stub) });
    drop.run(String(e.body.id));
  }
  if (ends === undefined) return { cut: { ...nothing(from, through), kept }, more: false };
  // Card GV59d4: the timeline's totals follow the reasons the stubs lost.
  countStubbed(db, stubbed, n);
  const saving = more
    ? { payload: null, skipped: SAVED_WITH_LAST }
    : projectionAtCut(db, options.maxSnapshotChars);
  // A part that others follow is read again as it now stands (log/run.ts); the
  // run's last is checked by the walk of the whole log.
  if (more && !walker.relink(ends.first, ends.last, n)) throw rangeChanged(walker);
  const prev = walker.cuts.at(-1)?.point ?? null;
  const boundary: RollupBoundary = {
    kind: "rollup",
    n,
    from,
    through,
    events: events.length,
    leaves: leaves.root(),
    stubs: stubs.root(),
    explanations: rows.root(),
    prev,
    // Card GV19: the projection as it stands, which the stubs left as it
    // was, saved with the cut when it equals the events; the boundary
    // commits to its digest.
    ...(saving.payload === null ? {} : { projection: snapshotDigest(saving.payload) }),
  };
  const { cut, checkpoint } = sealCut(db, context, options, boundary, !more);
  const snapshot =
    saving.payload === null
      ? null
      : storeSnapshot(db, saving.payload, {
          kind: "rollup",
          n,
          pos: cut.pos,
          size: cut.point.size,
          root: checkpoint.root,
          head: checkpoint.head,
          at: options.at,
        });
  const doc: Omit<RollupFile, "events" | "explanations"> = {
    format: ROLLUP_FORMAT,
    version: CUT_FILE_VERSION,
    log,
    chain_version: 3,
    n,
    range: { from, through },
    root: checkpoint.root,
    prev,
    frontier: cut.before.frontier,
    prev_hash: cut.before.hash,
    consistency: cut.consistency,
    pos: cut.pos,
    boundary: chainCanonical(boundary),
    checkpoint: fileCheckpoint(checkpoint),
  };
  const { bytes, codec, raw } = encodeRollupFile(doc, events, explanations, options.codec);
  const file = cutFileName(log, "rollup", n, codec);
  const sha256 = sha256Hex(bytes);
  db.prepare(
    "INSERT INTO rollups (n, from_seq, through_seq, events, explanations, pos, size, root, file, sha256, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  ).run(
    n,
    from,
    through,
    events.length,
    explanations.length,
    cut.pos,
    cut.point.size,
    checkpoint.root,
    file,
    sha256,
    options.at,
  );
  options.write(file, bytes);
  return {
    more,
    cut: {
      ...nothing(from, through),
      kept,
      n,
      file,
      sha256,
      bytes: bytes.length,
      raw_bytes: raw,
      codec,
      events: events.length,
      explanations: explanations.length,
      checkpoint,
      snapshot,
      snapshot_skipped: saving.skipped,
    },
  };
}

/** Where a rolled-up read went: its rollup's number, file and sha256. */
export interface RolledUp {
  rollup: number;
  file: string;
  sha256: string;
}

/**
 * The rollup that holds `event`'s reason and explanation rows, or null when
 * it is not a rolled-up read's stub (GV18's review: an explain of a read
 * whose rows left the log says where they went, rather than answer nothing).
 * Says nothing to an actor by itself: the caller has checked the read is the
 * actor's own, as Plane.explain does.
 */
export function rolledUpRead(db: Db, event: Pick<MemoryEvent, "op" | "reason">): RolledUp | null {
  const mark = stubMark(event);
  if (mark === null) return null;
  const row = db.prepare("SELECT file, sha256 FROM rollups WHERE n = ?").get(mark.rollup);
  if (!row) return null;
  return { rollup: mark.rollup, file: String(row.file), sha256: String(row.sha256) };
}

/**
 * Whether a read event's reason says more than its counts, a guard's mark
 * and a narrowing (GV18's review, finding 1): a reason the read path did not
 * write (an export, card E9.8; a scope listing, card E8.14; an older format),
 * or one naming a validity time (readValidAt), a by-id target
 * (readByIdTarget) or an agent's act for its person (clauseIn, card TW62).
 * The dogfood report, the Knowledge lineage, the subject access report and
 * the person's notices read those from the stored reason, so such a read
 * stays live. What a moved read's reason held beyond that, its counts, is
 * read from its file; nothing reads them from an old read but an explain.
 */
export function namesMore(body: MemoryEvent): boolean {
  return (
    parseReadReason(body.reason) === null ||
    readValidAt(body) !== null ||
    readByIdTarget(body) !== null ||
    clauseIn(body.reason) !== null
  );
}
