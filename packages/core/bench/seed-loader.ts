// The bulk seeding loader (card GV2; ADR 0073, decision 14): a log of many
// items built in minutes instead of the hours Plane.write would take one at a
// time (card X15 measured 10,000 items in 578 seconds and put 100,000 at about
// 16 hours, since every write reads the whole projection).
//
// For each item it appends exactly the event Plane.write appends for a new,
// allowed write with nothing in its way: the item is checked by the schema,
// judged by the write gate's own pure judgement (judgeWrite, the same call
// Plane.write makes, with the same consent lookup), written to the store, and
// recorded by appendEvent with the store's ref, so the event body, the
// projection row and the hash chain link (on a handle that keeps the chain)
// are the plane's own. The events of `batch` items are appended in one
// transaction, each append a savepoint inside it, so the chain is kept link
// by link and a failed batch leaves nothing of itself.
//
// What it does not do: it reads the log once at the start, not before each
// write, so it does not run the checks that read the log as it stands (an id
// already held, a retired copy of the content, an erasure, a hold, the
// content floor of an earlier version) and it never evicts. It therefore
// refuses, before anything is written, an id the log or the batch already
// holds, an item whose lineage is not empty, a write the gate does not allow
// as active, and a population that would put more items in a scope than the
// policy's retention budget for it. Within those bounds its log equals the
// log Plane.write builds from the same items, ids and clock, byte for byte
// (packages/core/test/bench/seed-loader.test.ts).
//
// The read history (seedReads, card GV2's fix pass, finding 1): each guard of
// the history appended as Plane.guard appends it, its read event and its
// explanation rows, computed by the read path's own pure parts (reachable,
// the plane's word match, evaluateRead, scoreComponents, the reason's
// formatter) over the projection read once; the same test shows a log with a
// history equal to one built by Plane.guard, byte for byte. It is a bench helper under
// packages/core/bench, reachable from no surface; it decides nothing.
import type { Actor } from "../src/actor.ts";
import type { Adapter } from "../src/adapter.ts";
import type { Db } from "../src/db/db.ts";
import { appendEvent, currentItems } from "../src/events.ts";
import { memoMarks } from "../src/plane/commit.ts";
import { declaredLookup } from "../src/plane/consent.ts";
import { accessTime, withholdMarked } from "../src/plane/read.ts";
import { formatReadReason } from "../src/plane/read-reason.ts";
import { scoreComponents } from "../src/plane/retrieve.ts";
import { judgeWrite, withContentFloor } from "../src/plane/write.ts";
import { evaluateRead, type ReadCheck, reachable, readRuleId } from "../src/policy/evaluate.ts";
import { retentionRule } from "../src/policy/retention.ts";
import { type Explanation, MemoryItem, type Policy, UNLABELLED_VERSION } from "../src/schema.ts";
import { compareTimestamps } from "../src/time.ts";
import { disclosedGrantsUsed } from "../src/visible.ts";

/** One guard of the read history: who asks, what, and the cap. */
export interface SeedRead {
  actor: Actor;
  question: string;
  k: number;
}

/** What a guard appends: its event's reason, rule and items, and its explanations. */
interface ReadRecord {
  at: string;
  reason: string;
  policy_id: string;
  item_ids: string[];
  explanations: Explanation[];
}

const contentText = (item: MemoryItem) =>
  (typeof item.content === "string" ? item.content : JSON.stringify(item.content)).toLowerCase();

/**
 * What Plane.guard records for `read` over `projected` at `requested`
 * (plane/read.ts, filteredRead with a guard's cap): the reachable items, the
 * plane's own match of the question's words (a store without search), the
 * read filter, the score components and their sum, the stable sort, the cap,
 * the explanations as the reader is shown them and the reason. Only the case
 * the loader admits: no store search, no withhold, no narrowing, no core
 * pipeline, a projection that does not change between the guards.
 */
function guardRecord(
  policy: Policy,
  projected: readonly MemoryItem[],
  read: SeedRead,
  accessAt: string,
  requested: string,
): ReadRecord {
  const { actor, question, k } = read;
  const validAt = requested;
  const terms = question.toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) throw new SeedRefused("a guard's question has at least one word");
  const live = projected.filter((i) => reachable(policy, actor, i));
  const share = new Map<string, number>();
  for (const item of live) {
    const body = contentText(item);
    const matched = terms.filter((t) => body.includes(t)).length;
    if (matched > 0) share.set(item.id, matched / terms.length);
  }
  const candidates = live.filter((i) => share.has(i.id));
  const counts: Record<ReadCheck, number> = {
    scope: 0,
    grant: 0,
    excluded: 0,
    "not-active": 0,
    expired: 0,
    "outside-validity": 0,
  };
  const passed = candidates.flatMap((item) => {
    const decision = evaluateRead(policy, actor, item, accessAt, validAt);
    counts[decision.check]++;
    return decision.admitted ? [{ item, decision }] : [];
  });
  const admitted = passed.map(({ item, decision }) => {
    const parts = scoreComponents(item, accessAt, share.get(item.id));
    const total = Object.values(parts).reduce((a, b) => a + b, 0);
    return { item, decision, parts, total };
  });
  admitted.sort((a, b) => b.total - a.total);
  const shown = admitted.slice(0, k);
  const explanations: Explanation[] = shown.map(({ item, decision, parts, total }, i) => ({
    item_id: item.id,
    rank: i + 1,
    score: { total, components: parts },
    policy_id: decision.policy_id,
    grants_used: disclosedGrantsUsed(policy, actor, item, decision.grants_used),
    validity: { at: validAt, valid_from: item.valid_from, valid_to: item.valid_to },
    schema_version: 1 as const,
  }));
  const filtered =
    counts.excluded + counts["outside-validity"] + counts["not-active"] + counts.expired;
  const reason = formatReadReason(
    {
      returned: shown.length,
      candidates: candidates.length,
      filtered,
      outside_validity: counts["outside-validity"],
      not_active: counts["not-active"],
      expired: counts.expired,
      excluded: counts.excluded,
      out_of_reach: projected.length - live.length,
    },
    compareTimestamps(validAt, accessAt) === 0 ? undefined : validAt,
    undefined,
    undefined,
    undefined,
    { cut: shown.length < admitted.length ? { k: shown.length, of: admitted.length } : null },
  );
  return {
    at: accessAt,
    reason,
    policy_id: readRuleId(policy, actor),
    item_ids: shown.map((a) => a.item.id),
    explanations,
  };
}

/**
 * Appends the read history: for each guard, in the order given, the read
 * event and explanation rows Plane.guard appends for it, `batch` guards per
 * transaction. The log's projection must not change between the guards (the
 * history is seeded with nothing else appended), so each distinct guard is
 * computed once over the projection read once and its record appended again
 * for every repeat, under a new id. Refused, before anything is appended, on a
 * store with its own search (the plane would ask it) or a log holding a
 * withhold (the read filter would consult it); the byte-for-byte test is
 * packages/core/test/bench/seed-loader.test.ts.
 */
export async function seedReads(
  deps: SeedDeps,
  reads: readonly SeedRead[],
  options: SeedOptions,
): Promise<{ events: number; batches: number; distinct: number }> {
  const { db, adapter, policy } = deps;
  if (adapter.search !== undefined)
    throw new SeedRefused("the store has its own search, which a guard would ask");
  if (withholdMarked(db)) throw new SeedRefused("the log holds a withhold");
  const batch = options.batch ?? DEFAULT_BATCH;
  const projected = currentItems(db);
  const accessAt = accessTime(db, options.at);
  const memo = new Map<string, ReadRecord>();
  const records = reads.map((read) => {
    const key = JSON.stringify([read.actor, read.question, read.k]);
    let record = memo.get(key);
    if (record === undefined) {
      record = guardRecord(policy, projected, read, accessAt, options.at);
      memo.set(key, record);
    }
    return { actor: read.actor, record };
  });
  let events = 0;
  let batches = 0;
  for (let start = 0; start < records.length; start += batch) {
    const slice = records.slice(start, start + batch);
    db.transaction(() => {
      const insert = db.prepare(
        "INSERT INTO explanations (read_id, rank, item_id, body) VALUES (?, ?, ?, ?)",
      );
      for (const { actor, record } of slice) {
        const appended = appendEvent(db, {
          id: options.newId(),
          ts: record.at,
          op: "read",
          item_id: null,
          actor: actor.id,
          scope_from: null,
          scope_to: null,
          decision: "allow",
          reason: record.reason,
          policy_id: record.policy_id,
          item_ids: record.item_ids,
          schema_version: UNLABELLED_VERSION,
        });
        for (const e of record.explanations)
          insert.run(appended.id, e.rank, e.item_id, JSON.stringify(e));
        events++;
      }
    });
    batches++;
    options.progress?.(Math.min(start + batch, records.length));
  }
  return { events, batches, distinct: memo.size };
}

/** One write the loader appends: the item and the actor that writes it. */
export interface SeedWrite {
  actor: Actor;
  item: MemoryItem;
}

export interface SeedOptions {
  /** The time of every write: its event's ts, and the time the gate judges at. */
  at: string;
  /** The id of each event, in append order, as the Plane's newId would give it. */
  newId: () => string;
  /** Items appended per transaction; default 1,000. */
  batch?: number;
  /** Called after each batch commits, with the items appended so far. */
  progress?: (appended: number) => void;
}

export interface SeedReport {
  items: number;
  events: number;
  batches: number;
}

/** What the loader needs of a plane: its log, its store and its policy. */
export interface SeedDeps {
  db: Db;
  adapter: Adapter;
  policy: Policy;
}

export class SeedRefused extends Error {
  override readonly name = "SeedRefused";
}

const DEFAULT_BATCH = 1000;

/**
 * Appends one allowed write event per item, in the order given, `batch` per
 * transaction (see the module comment). Throws SeedRefused, before anything
 * of the population is written, for a write the loader cannot append exactly
 * as Plane.write would.
 */
export async function seedItems(
  deps: SeedDeps,
  writes: readonly SeedWrite[],
  options: SeedOptions,
): Promise<SeedReport> {
  const { db, adapter, policy } = deps;
  const batch = options.batch ?? DEFAULT_BATCH;
  if (!Number.isInteger(batch) || batch < 1)
    throw new SeedRefused(`the batch must be a positive integer, not ${batch}`);
  const held = new Set<string>();
  const inScope = new Map<string, number>();
  for (const item of currentItems(db)) {
    held.add(item.id);
    const key = `${item.scope}\u0000${item.class}`;
    if (item.status === "active") inScope.set(key, (inScope.get(key) ?? 0) + 1);
  }
  // One consent reading, as Plane.write takes one per write: the log is not
  // changed by anything it reads, and the loader appends no consent act.
  const consent = declaredLookup(db, memoMarks(db));
  const planned = writes.map(({ actor, item: input }, n) => {
    const parsed = MemoryItem.safeParse(input);
    if (!parsed.success)
      throw new SeedRefused(`write ${n}: the item fails the schema: ${parsed.error.message}`);
    const item = parsed.data;
    if (held.has(item.id)) throw new SeedRefused(`write ${n}: item ${item.id} is already held`);
    if (item.lineage.length > 0)
      throw new SeedRefused(
        `write ${n}: item ${item.id} names a lineage; the loader writes new items only`,
      );
    held.add(item.id);
    const judged = judgeWrite(
      policy,
      actor,
      item,
      undefined,
      new Map(),
      options.at,
      undefined,
      null,
      consent.lookup,
    );
    const { decision } = judged;
    if (decision.decision !== "allow" || decision.status !== "active")
      throw new SeedRefused(
        `write ${n}: the gate gives ${decision.decision}${decision.status ? ` (${decision.status})` : ""}: ${decision.reason}`,
      );
    const key = `${item.scope}\u0000${item.class}`;
    const count = (inScope.get(key) ?? 0) + 1;
    inScope.set(key, count);
    const budget = retentionRule(policy, item.scope, item.class)?.budget ?? null;
    if (budget !== null && count > budget)
      throw new SeedRefused(
        `write ${n}: ${item.scope} would hold ${count} ${item.class} items, past the policy's budget of ${budget}; the loader never evicts`,
      );
    const [final, note] = withContentFloor(judged.item, judged.provenanceNote, null);
    return { actor, item: final, decision, note };
  });
  let events = 0;
  let batches = 0;
  for (let start = 0; start < planned.length; start += batch) {
    const slice = planned.slice(start, start + batch);
    // The store gets each item as it will stand, as Plane.write gives it; the
    // adapter's ref is recorded, never the caller's.
    const stored: MemoryItem[] = [];
    for (const { item, decision } of slice) {
      const toStore = { ...item, status: decision.status, store_ref: null } as MemoryItem;
      const ref = await adapter.write(toStore);
      stored.push({ ...toStore, store_ref: ref } as MemoryItem);
    }
    db.transaction(() => {
      slice.forEach(({ actor, item, decision, note }, k) => {
        appendEvent(db, {
          ts: options.at,
          op: "write",
          actor: actor.id,
          scope_from: null,
          schema_version: 1,
          item_id: item.id,
          scope_to: item.scope,
          decision: decision.decision,
          reason: `${decision.reason}; ${note}`,
          policy_id: decision.policy_id,
          id: options.newId(),
          item: stored[k] as MemoryItem,
        });
        events++;
      });
    });
    batches++;
    options.progress?.(Math.min(start + batch, planned.length));
  }
  return { items: planned.length, events, batches };
}
