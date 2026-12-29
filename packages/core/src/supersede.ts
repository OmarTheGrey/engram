// Supersession (card L6): the head of a supersession chain over lineage, and
// the plan a surface shows a person before an accepted close is applied.
//
// `resolveSupersessionHead` is copied from Remnic
// (https://github.com/joshuaswarren/remnic, commit
// ce22909cc219e36d0e31b1158a4ab74f175008a0,
// packages/remnic-core/src/shared-context/supersession-chain.ts, MIT,
// copyright (c) 2025 Joshua Warren; the notice is in NOTICE), with its tests
// (test/unit/supersede.test.ts). Modified here: an item lists every id it
// supersedes (`lineage`, schema.ts) where Remnic's names one (`supersedes`),
// so each lineage id is a link; the head is `head_id`; ids are not trimmed and
// blank ids are not special, since the contract's ids are UUIDv7s.
//
// `planSupersession` reads the projection (no store, no clock, no model) as
// the asking actor may see it, and `acceptedClosures` turns the closes a
// person accepted into the new versions a surface writes through
// Plane.write, so the write gate decides each and the log records it.
// `writeClosures` writes them and answers with each as the actor is shown it
// (card RD1, visible.ts), so no surface builds that disclosure itself. The
// read path does not call any of this: what a read returns is unchanged.
import { z } from "zod";
import { type Actor, InvalidCallError } from "./actor.ts";
import type { Db } from "./db/db.ts";
import { logUnavailable } from "./db/unavailable.ts";
import { eventsAfter, lastSeq } from "./events.ts";
import { itemById } from "./items.ts";
import { proposeSupersession, SupersessionProposal } from "./lint/supersession.ts";
import { asking, everyReached, keptFrom, reachedView } from "./plane/reached.ts";
import type { Plane, WriteResult } from "./plane.ts";
import { evaluateRead } from "./policy/evaluate.ts";
import type { MemoryEvent, MemoryItem, Policy } from "./schema.ts";
import { disclosedEvent, disclosedItem, disclosedWrite } from "./visible.ts";

/** What the resolver reads of an item: its id and the ids it supersedes. */
export interface SupersessionLink {
  id: string;
  /** Ids of the versions this one supersedes (MemoryItem.lineage). */
  lineage: readonly string[];
}

export const MAX_SUPERSESSION_DEPTH = 32;

/** The resolver's answer: the head and the chain to it, or a typed error and the chain walked. */
export const SupersessionChain = z.discriminatedUnion("ok", [
  z.strictObject({ ok: z.literal(true), head_id: z.string(), chain: z.array(z.string()) }),
  z.strictObject({
    ok: z.literal(false),
    error: z.enum(["unknown_id", "cycle_detected", "depth_exceeded"]),
    chain: z.array(z.string()),
  }),
]);
export type SupersessionChainResult = z.infer<typeof SupersessionChain>;

/**
 * Resolve the live head of the supersession chain that starts at `startId`.
 *
 * Direction: forward. A successor of id X is an item whose lineage lists X.
 * The head is the item that nothing supersedes.
 *
 * Fork policy: when two items supersede the same id, the lexicographically
 * smallest successor id wins. This keeps the result dependent only on the
 * item set, never on array order.
 *
 * Errors are values, not throws: `unknown_id` for a start no item holds,
 * `cycle_detected` when the walk meets an id it has seen (an item naming
 * itself included), `depth_exceeded` when the chain would grow past
 * `maxDepth` ids (32 by default). Only a malformed `maxDepth` throws.
 *
 * Pure: reads the input, mutates nothing, performs no I/O.
 */
export function resolveSupersessionHead(input: {
  items: readonly SupersessionLink[];
  startId: string;
  maxDepth?: number;
}): SupersessionChainResult {
  const { items, maxDepth, startId: start } = input;
  if (maxDepth !== undefined && (!Number.isInteger(maxDepth) || maxDepth < 1)) {
    throw new RangeError(`maxDepth must be a positive integer, got ${maxDepth}`);
  }
  const depth = maxDepth ?? MAX_SUPERSESSION_DEPTH;

  // Build the id set and the successor map.
  const ids = new Set<string>();
  const successorOf = new Map<string, string>();
  for (const item of items) {
    ids.add(item.id);
    for (const target of item.lineage) {
      // Fork resolution: keep the smallest successor id for determinism.
      const best = successorOf.get(target);
      if (best === undefined || item.id < best) successorOf.set(target, item.id);
    }
  }

  if (!ids.has(start)) return { ok: false, error: "unknown_id", chain: [] };

  const chain = [start];
  const visited = new Set<string>([start]);
  let current = start;
  for (;;) {
    const next = successorOf.get(current);
    if (next === undefined) return { ok: true, head_id: current, chain };
    if (visited.has(next)) return { ok: false, error: "cycle_detected", chain };
    if (chain.length + 1 > depth) return { ok: false, error: "depth_exceeded", chain };
    chain.push(next);
    visited.add(next);
    current = next;
  }
}

/** What a surface shows before anything is applied (card L6). */
export const SupersessionPlan = z.strictObject({
  /** The item asked about: the new version, whose lineage names the candidates. */
  item_id: z.string(),
  /** The head of its chain among what the actor may read; an error stops the proposals. */
  head: SupersessionChain,
  /** The proposals for the item against every ancestor the actor may read, by id. */
  proposals: z.array(SupersessionProposal),
});
export type SupersessionPlan = z.infer<typeof SupersessionPlan>;

/**
 * The plan for `itemId` as `actor` may see the projection at `at` (the
 * read's access time, `accessTime`). Only items the read filter admits for
 * the actor at `at` take part (evaluateRead: active, not past its ttl,
 * inside its validity window, by a readable scope or a live grant; review
 * fix L6-1), as the start, as a link of its chain and as a candidate. An
 * item the actor could not read so changes nothing in the plan: asked
 * about, it is `unknown_id` exactly as an id no item holds; named in a
 * lineage, it is as absent as a dangling id. So a retired version
 * supersedes nothing (as in items.ts), and a version not yet valid at `at`
 * cannot be planned until it is. A cycle in the chain forward from the item,
 * or a chain deeper than 32, is reported and proposes nothing: the lineage
 * needs a person first. Otherwise the candidates are the item's ancestors,
 * walked breadth first through admitted items with each id visited once (so
 * a cycle among the ancestors ends the walk there, each ancestor a candidate
 * once), and the proposals are `proposeSupersession`'s.
 */
export function planSupersession(
  db: Db,
  policy: Policy,
  actor: Actor,
  itemId: string,
  at: string,
): SupersessionPlan {
  // An item a withhold in force keeps from the actor (card TW11) takes no
  // part either: it answers as an id no item holds.
  const asker = asking({ db, policy, actor, at });
  const withheld = keptFrom(asker);
  const readable = new Map(
    // Only an item the actor reaches can be admitted (card GV59d4).
    everyReached(asker)
      .filter((i) => evaluateRead(policy, actor, i, at).admitted && !withheld(actor, i))
      .map((i) => [i.id, i]),
  );
  const start = readable.get(itemId);
  if (start === undefined)
    return { item_id: itemId, head: { ok: false, error: "unknown_id", chain: [] }, proposals: [] };
  const head = resolveSupersessionHead({ items: [...readable.values()], startId: itemId });
  if (!head.ok) return { item_id: itemId, head, proposals: [] };

  const seen = new Set([itemId]);
  const queue = [...start.lineage];
  const ancestors: MemoryItem[] = [];
  for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
    if (seen.has(id)) continue;
    seen.add(id);
    const ancestor = readable.get(id);
    if (ancestor === undefined) continue;
    ancestors.push(ancestor);
    queue.push(...ancestor.lineage);
  }
  return { item_id: itemId, head, proposals: proposeSupersession(start, ancestors) };
}

/**
 * The candidate with an accepted close applied, as the new version a
 * governed update writes in place (ADR 0005, decision D1): the same id, its
 * valid_to the proposed end, its version plus one, no store_ref (the
 * adapter's is recorded). Status and everything else are unchanged, so
 * nothing is retired. Plane.write keeps the item's provenance for a close
 * (card E2.15, plane/write.ts `keptOnClose`): it judges the close at the
 * closer's own source, as for any rewrite, and records the content as still
 * coming from whom it came; the closer is the event's actor.
 */
export function closedVersion(candidate: MemoryItem, proposal: SupersessionProposal): MemoryItem {
  if (proposal.action !== "close" || proposal.valid_to === null)
    throw new InvalidCallError(`supersession: the proposal for ${proposal.item_id} is not a close`);
  if (proposal.item_id !== candidate.id)
    throw new InvalidCallError(
      `supersession: the proposal is about ${proposal.item_id}, not ${candidate.id}`,
    );
  return {
    ...candidate,
    valid_to: proposal.valid_to,
    version: candidate.version + 1,
    store_ref: null,
  } as MemoryItem;
}

/**
 * The new versions to write for the closes `accept` names, each once, in the
 * plan's order. An id the plan proposes no close for (a review, nothing, or
 * an item the actor cannot read) is refused with InvalidCallError before
 * anything is written, so a call applies all it names or nothing.
 */
export function acceptedClosures(
  db: Db,
  plan: SupersessionPlan,
  accept: readonly string[],
): MemoryItem[] {
  const wanted = new Set(accept);
  const closes = plan.proposals.filter((p) => p.action === "close" && wanted.has(p.item_id));
  const missing = [...wanted].filter((id) => !closes.some((p) => p.item_id === id));
  if (missing.length > 0)
    throw new InvalidCallError(
      `supersession: no close is proposed for ${missing.join(", ")} by ${plan.item_id}; only a proposed close can be accepted`,
    );
  return closes.map((p) => {
    const candidate = itemById(db, p.item_id);
    if (candidate === undefined)
      throw new InvalidCallError(`supersession: item ${p.item_id} is no longer projected`);
    return closedVersion(candidate, p);
  });
}

/** What writeClosures answers: the closes sent, the write of each, and the one a store refused. */
export interface ClosuresWritten {
  submitted: MemoryItem[];
  applied: WriteResult[];
  stopped: { item_id: string; event: MemoryEvent } | null;
}

/**
 * Write accepted closes in order, each one Plane.write (card L6). A store
 * that refuses a close after the gate allowed it (Plane.write logs the deny
 * and throws, decision D6) stops the loop: that close and its deny event
 * are `stopped`, the writes before it are in `applied`, and none after it
 * is sent (review fix L6-3). A plan proposes at most one close, so a surface
 * gives one at most; this takes any number. The answer is the actor's view
 * (card RD1, review finding 6): each close, write and event through
 * visible.ts, since a close is built from the item as the log holds it.
 */
export async function writeClosures(
  on: { plane: Pick<Plane, "write">; db: Db; policy: Policy },
  actor: Actor,
  closes: readonly MemoryItem[],
  at: string,
): Promise<ClosuresWritten> {
  const { plane, db, policy } = on;
  const submitted: MemoryItem[] = [];
  const applied: WriteResult[] = [];
  let stopped: ClosuresWritten["stopped"] = null;
  for (const item of closes) {
    const mark = lastSeq(db);
    submitted.push(item);
    try {
      applied.push(await plane.write(actor, item, at));
    } catch (e) {
      // A log that cannot answer recorded no deny: its own error says what is
      // known, and an event found now could be the close's own allow.
      if (logUnavailable(e)) throw e;
      const event = eventsAfter(db, mark).findLast((x) => x.item_id === item.id);
      if (event === undefined) throw e;
      stopped = { item_id: item.id, event };
      break;
    }
  }
  // The items the answer shows, as they stand, and what their lineages name.
  const shown = [
    ...submitted.map((i) => i.id),
    ...applied.flatMap((w) => [w.event, ...w.retention].flatMap((e) => e.item_id ?? [])),
    ...(stopped === null ? [] : [stopped.item_id]),
  ];
  const view = reachedView(db, policy, actor, at, shown);
  return {
    submitted: submitted.map((i) => disclosedItem(actor, i, view)),
    applied: applied.map((w) => disclosedWrite(actor, w, view)),
    stopped: stopped && { ...stopped, event: disclosedEvent(actor, stopped.event, view) },
  };
}
