// Card GV59d1's oracle: the read path (plane/read.ts) as it stood at 1eaaf4626, before the card,
// its comments left out (they are in that commit) and its imports from src for
// everything the card did not change. The guard it gives resolves the asker's
// reach from its principal snapshot and reads every candidate whole.
// Frozen: test/property/guard-hits.test.ts holds src's guard to its answers,
// byte for byte. Edited once, where it was wrong (indexCandidates).
import {
  type Actor,
  ExplainDeniedError,
  InvalidCallError,
  UnknownReadError,
} from "../../../src/actor.ts";
import { strictContentHash } from "../../../src/content-hash.ts";
import { sealableOn } from "../../../src/crypto/sealed.ts";
import { DbLockWaitError } from "../../../src/db/db.ts";
import { appendEvent, headAfter, noteHead, type ProjectionHead } from "../../../src/events.ts";
import {
  byCode,
  grantHolders,
  ownUncleared,
  partitionsIn,
  reachOf,
  reachOne,
  reachSome,
  reachWork,
  readableScopes,
  termShare,
} from "../../../src/items.ts";
import { isAsk } from "../../../src/plane/ask-mark.ts";
import { itemOrigins } from "../../../src/plane/origins.ts";
import { EVENTS_AFTER_SQL, HEAD_ROW_SQL, notePartitions } from "../../../src/plane/prefetch.ts";
import {
  confirmUnderLock,
  resolvePrincipal,
  StaleSnapshotError,
} from "../../../src/plane/principal.ts";
import { formatReadReason, shownReadReason, type Viewing } from "../../../src/plane/read-reason.ts";
import {
  matchesQuery,
  queryTerms,
  retrieve,
  scoreComponents,
} from "../../../src/plane/retrieve.ts";
import {
  matchedTerms,
  partitionOf,
  sealedIn,
  TEXT_INDEX_FETCH_DEFAULT,
  termComponents,
  totalFromHits,
  wordTerms,
} from "../../../src/plane/text-index.ts";
import { withholdRowsReached } from "../../../src/plane/withhold-table.ts";
import { checkCall } from "../../../src/plane/write.ts";
import type { PlaneDeps, ReadQuery, ReadResult, ReadWithin } from "../../../src/plane.ts";
import { type AudienceReach, audienceReach, heardAt } from "../../../src/policy/audience.ts";
import {
  type ClearSql,
  clearanceFilter,
  clearSqlOf,
  eitherKept,
  purposeProblem,
} from "../../../src/policy/clearance.ts";
import {
  evaluateRead,
  type ReadCheck,
  readableScope,
  readRuleId,
} from "../../../src/policy/evaluate.ts";
import { retentionRule } from "../../../src/policy/retention.ts";
import { inForce, withheldFrom } from "../../../src/policy/withhold.ts";
import {
  type Match,
  projectionOverride,
  type Reach,
  type ReachLookup,
} from "../../../src/projection-seam.ts";
import {
  type Explanation,
  Id,
  MemoryClass,
  type MemoryEvent,
  type MemoryItem,
  Principal,
  Scope,
  UNLABELLED_VERSION,
} from "../../../src/schema.ts";
import { addSeconds, compareTimestamps } from "../../../src/time.ts";
import { disclosedGrantsUsed, disclosedItem } from "../../../src/visible.ts";
import {
  type Fetched,
  type FetchedRow,
  type FetchTimes,
  fetchIndexed,
  fetchOrder,
} from "./fetch.ts";

function withContents(reach: Reach, items: readonly MemoryItem[]) {
  const held = reach.contents(items.map((i) => i.id));
  return items.flatMap((i) =>
    held.has(i.id) ? [{ id: i.id, content: held.get(i.id) as MemoryItem["content"] }] : [],
  );
}

export async function matching(
  { adapter }: PlaneDeps,
  reach: Reach,
  scopes: readonly string[],
  text: string | undefined,
): Promise<Match | undefined> {
  const query = text ?? "";
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return undefined;
  if (!adapter.search) {
    const share = termShare(withContents(reach, reach.items), terms);
    return { order: [...share.keys()], share };
  }
  const inScope = new Set(reach.items.filter((i) => scopes.includes(i.scope)).map((i) => i.id));
  const hits = scopes.length === 0 ? [] : await adapter.search(query, [...scopes]);
  reach.contents(hits.filter((h) => inScope.has(h.id)).map((h) => h.id));
  const hitHash = new Map<string, string>();
  const diverged = new Set<string>();
  for (const h of hits) {
    if (!inScope.has(h.id)) continue;
    const hash = strictContentHash(h.content);
    if (!hitHash.has(h.id)) hitHash.set(h.id, hash);
    if (reach.hashOf(h.id) !== hash) diverged.add(h.id);
  }
  const share = termShare(
    withContents(
      reach,
      reach.items.filter((i) => !inScope.has(i.id) || diverged.has(i.id)),
    ),
    terms,
  );
  const order = [
    ...new Set(hits.map((i) => i.id).filter((id) => inScope.has(id) && !diverged.has(id))),
  ];
  return { order: [...order, ...share.keys()], share, hits: hitHash };
}

function checkWithin(within: unknown): void {
  const fail = (why: string) => {
    throw new InvalidCallError(`Plane.read: invalid within: ${why}`);
  };
  if (within === null || typeof within !== "object" || Array.isArray(within))
    fail("expected an object");
  const w = within as Record<string, unknown>;
  for (const k of Object.keys(w))
    if (!["scopes", "owner", "classes", "origins", "held", "admitted", "logOwner"].includes(k))
      fail(`unknown field ${k}`);
  if (w.scopes === undefined && w.owner === undefined) fail("give scopes, an owner, or both");
  if (
    w.scopes !== undefined &&
    (!Array.isArray(w.scopes) || w.scopes.some((x) => !Scope.safeParse(x).success))
  )
    fail("scopes must be a list of scopes");
  if (w.owner !== undefined && !Principal.safeParse(w.owner).success)
    fail("owner must be a principal");
  if (
    w.classes !== undefined &&
    (!Array.isArray(w.classes) || w.classes.some((x) => !MemoryClass.safeParse(x).success))
  )
    fail("classes must be a list of classes");
  for (const k of ["origins", "held", "admitted", "logOwner"])
    if (w[k] !== undefined && typeof w[k] !== "boolean") fail(`${k} must be true or false`);
  if (w.admitted === true && w.held === true) fail("admitted and held exclude each other");
  if (w.logOwner === true && w.owner === undefined) fail("logOwner needs an owner");
}

function withinMatches(within: ReadWithin, item: MemoryItem): boolean {
  const kept =
    (within.scopes?.includes(item.scope) ?? false) ||
    (within.owner !== undefined && item.owner === within.owner);
  return kept && (within.classes === undefined || within.classes.includes(item.class));
}

function withinWords(within: ReadWithin): string {
  const parts = [
    ...(within.scopes === undefined ? [] : ["scope"]),
    ...(within.owner === undefined ? [] : ["owner"]),
    ...(within.classes === undefined ? [] : ["class"]),
    ...(within.admitted === true ? ["admitted"] : []),
  ];
  return parts.length === 1
    ? (parts[0] as string)
    : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}

export async function readOne(
  deps: PlaneDeps,
  actor: Actor,
  itemId: string,
  query: Omit<ReadQuery, "text">,
): Promise<ReadResult> {
  checkCall(actor, query?.at, "readById");
  if (!Id.safeParse(itemId).success)
    throw new InvalidCallError(
      `Plane.readById: invalid item id ${JSON.stringify(itemId)}; expected a UUIDv7`,
    );
  return filteredRead(
    deps,
    actor,
    {
      at: query.at,
      valid_at: query.valid_at,
      ...(query.purpose === undefined ? {} : { purpose: query.purpose }),
    },
    itemId,
  );
}

function byIdCandidate(
  policy: PlaneDeps["policy"],
  actor: Actor,
  item: MemoryItem,
  at: string,
  validAt: string,
): boolean {
  return (
    readableScope(policy, actor, item.scope) ||
    evaluateRead(policy, actor, item, at, validAt).admitted
  );
}

function fetchLimit(deps: PlaneDeps): number {
  const r = deps.retrieval;
  return r?.pipeline === "index" ? (r.fetch ?? TEXT_INDEX_FETCH_DEFAULT) : TEXT_INDEX_FETCH_DEFAULT;
}

const NO_FETCH_LIMIT = 2 ** 31 - 2;

export const DEADLINE_FETCH_PER_MS = 50;

export function deadlineFetchLimit(limit: number, leftMs: number): number {
  if (!(leftMs > 0)) return 0;
  return Math.min(limit, Math.floor(leftMs * DEADLINE_FETCH_PER_MS));
}

function ruleTtlPassed(policy: PlaneDeps["policy"], row: FetchedRow, at: string): boolean {
  const ttl = retentionRule(policy, row.scope, row.class as MemoryItem["class"])?.ttl ?? null;
  if (ttl === null) return false;
  const end = addSeconds(row.valid_from, ttl);
  return end !== null && compareTimestamps(end, at) <= 0;
}

interface IndexedCandidates {
  items: MemoryItem[];
  cut: boolean;
  hits: ReadonlyMap<string, number>;
}

const NOTHING_ASKED: IndexedCandidates = { items: [], cut: false, hits: new Map() };

function indexCandidates(
  deps: Pick<PlaneDeps, "db" | "policy">,
  pool: Pool,
  scopes: readonly string[],
  words: readonly string[],
  limit: number,
  times: FetchTimes,
  wholeOf: (items: readonly MemoryItem[]) => MemoryItem[],
  admits: (item: MemoryItem) => boolean,
  clear?: ClearSql,
  own?: readonly MemoryItem[],
): IndexedCandidates {
  const { db, policy } = deps;
  const readable = new Set(scopes);
  const sealed = sealedIn(db, scopes).flatMap((id) => {
    const i = pool.get(id);
    return i === undefined ? [] : [i];
  });
  const partitions = partitionsIn(db, scopes, clear).map(partitionOf).sort();
  notePartitions(db, scopes, clear, partitions);
  const ownBelow = (own ?? (clear === undefined ? [] : ownUncleared(db, clear, scopes))).flatMap(
    (o) => {
      const i = pool.get(o.id);
      return i === undefined ? [] : [i];
    },
  );
  const byContent = new Map<string, MemoryItem>();
  for (const i of [...pool.outside(readable), ...sealed, ...ownBelow]) byContent.set(i.id, i);
  const found = new Map<string, Fetched>();
  for (const i of wholeOf([...byContent.values()])) {
    const hits = matchedTerms(i.content, words).length;
    if (hits > 0) found.set(i.id, { id: i.id, hits, live: admits(i), valid_from: i.valid_from });
  }
  for (let m = limit + 1; ; ) {
    const got = fetchIndexed(db, partitions, words, m, times);
    const kept = got
      .filter((g) => pool.get(g.id) !== undefined)
      .map((g) => ({ ...g, live: g.live && !ruleTtlPassed(policy, g, times.at) }));
    const live = kept.filter((g) => g.live).length;
    // The one edit made here since: a withheld item took a place among the
    // matches past the last live one, so `filtered` moved with it (log entry
    // 2026-12-28-gv59d1-failure-filtered-moved-with-the-hidden).
    if (got.length < m || live > limit || (got.at(-1)?.live !== true && kept.length >= limit)) {
      for (const g of kept) found.set(g.id, g);
      break;
    }
    m += got.length - live;
  }
  const ordered = [...found.values()].sort(fetchOrder);
  const chosen = ordered.slice(0, limit);
  return {
    items: pool.inOrder(chosen.map((f) => f.id)),
    cut: ordered[limit]?.live === true,
    hits: new Map(chosen.map((f) => [f.id, f.hits] as const)),
  };
}

interface Pool {
  get(id: string): MemoryItem | undefined;
  outside(readable: ReadonlySet<string>): readonly MemoryItem[];
  inOrder(ids: readonly string[]): MemoryItem[];
}

function listPool(items: readonly MemoryItem[]): Pool {
  let byId: Map<string, MemoryItem> | undefined;
  const map = () => {
    byId ??= new Map(items.map((i) => [i.id, i] as const));
    return byId;
  };
  return {
    get: (id) => map().get(id),
    outside: (readable) => items.filter((i) => !readable.has(i.scope)),
    inOrder: (ids) => {
      const chosen = new Set(ids);
      return items.filter((i) => chosen.has(i.id));
    },
  };
}

function lookupPool(lookup: ReachLookup): Pool {
  return {
    get: (id) => lookup.get(id),
    outside: (readable) => lookup.outside(readable),
    inOrder: (ids) =>
      [...ids].sort(byCode).flatMap((id) => {
        const i = lookup.get(id);
        return i === undefined ? [] : [i];
      }),
  };
}

export const READ_STAGES = ["resolve", "fetch", "filter", "rank", "record"] as const;
export type ReadStage = (typeof READ_STAGES)[number];

export interface ReadHooks {
  mark?: (stage: ReadStage) => void;
  cap?: number;
  candidates?: readonly string[];
  left?: () => number;
  report?: (r: RankReport) => void;
  audience?: { actors: readonly Actor[]; size: number; digest: string };
  observe?: (o: DecisionView) => void;
  viewing?: Viewing;
  viewedScopes?: readonly string[];
}

export interface DecisionView {
  candidates: readonly { item: MemoryItem; decision: ReturnType<typeof evaluateRead> }[];
  ranked: readonly string[];
  shown: readonly string[];
  indexed: boolean;
  words: readonly string[];
}

export interface RankReport {
  fetched: number;
  admitted: number;
  ranked: number;
  fetchCut: boolean;
  fetchLimit: number | null;
  byDeadline: boolean;
}

export class DeadlineMissError extends Error {
  override readonly name = "DeadlineMissError";
}

export async function filteredRead(
  deps: PlaneDeps,
  actor: Actor,
  query: ReadQuery,
  only?: string,
  hooks?: ReadHooks,
): Promise<ReadResult> {
  try {
    return await readOnce(deps, actor, query, only, hooks, true);
  } catch (e) {
    if (!(e instanceof StaleSnapshotError)) throw e;
    return readOnce(deps, actor, query, only, hooks, false);
  }
}

async function readOnce(
  deps: PlaneDeps,
  actor: Actor,
  query: ReadQuery,
  only: string | undefined,
  hooks: ReadHooks | undefined,
  snapshots: boolean,
): Promise<ReadResult> {
  const prepared = await prepareRead(deps, actor, query, only, hooks, snapshots);
  const left = hooks?.left?.();
  if (left !== undefined && !(left > 0)) throw new DeadlineMissError();
  let result: ReadResult;
  try {
    result = deps.db.transaction(
      () => decideRead(deps, prepared).record(),
      left === undefined ? undefined : { waitMs: left },
    );
  } catch (e) {
    if (left !== undefined && e instanceof DbLockWaitError) throw new DeadlineMissError();
    throw e;
  }
  hooks?.mark?.("record");
  return result;
}

export async function decideUnrecorded(
  deps: PlaneDeps,
  actor: Actor,
  query: ReadQuery,
  hooks: ReadHooks,
): Promise<void> {
  for (const snapshots of [true, false]) {
    const prepared = await prepareRead(deps, actor, query, undefined, hooks, snapshots);
    try {
      deps.db.transaction(() => {
        decideRead(deps, prepared);
      });
      return;
    } catch (e) {
      if (!(e instanceof StaleSnapshotError) || !snapshots) throw e;
    }
  }
}

export interface PreparedRead {
  readonly actor: Actor;
  readonly query: ReadQuery;
  readonly only: string | undefined;
  readonly hooks: ReadHooks | undefined;
  readonly requested: string;
  readonly validAt: string;
  readonly within: ReadWithin | undefined;
  readonly proposed: readonly string[] | undefined;
  readonly spellings: readonly string[];
  readonly resolved: ReturnType<typeof resolvePrincipal> | undefined;
  readonly reach: Reach | undefined;
  readonly scopes: readonly string[];
  readonly core: boolean;
  readonly indexed: boolean;
  readonly terms: ReturnType<typeof queryTerms>;
  readonly words: ReturnType<typeof wordTerms>;
  readonly searched: Awaited<ReturnType<typeof matching>> | undefined;
  readonly clear: ClearSql | undefined;
  readonly audience: AudienceReach | undefined;
}

export interface DecidedRead {
  readonly at: string;
  readonly requested: string;
  record(): ReadResult;
}

export async function prepareRead(
  deps: PlaneDeps,
  actor: Actor,
  query: ReadQuery,
  only: string | undefined,
  hooks: ReadHooks | undefined,
  snapshots: boolean,
): Promise<PreparedRead> {
  const prepared = prepareReadSync(deps, actor, query, only, hooks, snapshots);
  const { core, indexed, reach, scopes } = prepared;
  if (core || indexed || reach === undefined) return prepared;
  return { ...prepared, searched: await matching(deps, reach, scopes, query.text) };
}

function prepareReadSync(
  deps: PlaneDeps,
  actor: Actor,
  query: ReadQuery,
  only: string | undefined,
  hooks: ReadHooks | undefined,
  snapshots: boolean,
): PreparedRead {
  const { db, policy } = deps;
  checkCall(actor, query?.at, only === undefined ? "read" : "readById");
  const requested = query.at;
  if (query.valid_at !== undefined)
    checkCall(
      actor,
      query.valid_at,
      only === undefined ? "read (valid_at)" : "readById (valid_at)",
    );
  const validAt = query.valid_at ?? requested;
  const within = query.within;
  if (within !== undefined) checkWithin(within);
  const purposeWrong = purposeProblem(policy, query.purpose);
  if (purposeWrong !== null)
    throw new InvalidCallError(
      `Plane.${hooks?.cap !== undefined ? "guard" : only === undefined ? "read" : "readById"}: invalid purpose: ${purposeWrong}`,
    );
  const proposed = hooks?.candidates;
  const byIds = only !== undefined || proposed !== undefined;
  const spellings =
    proposed === undefined
      ? []
      : [...new Set(proposed.flatMap((p) => [p, p.toLowerCase(), p.toUpperCase()]))];
  const clear = clearSqlOf(policy, actor, query.purpose);
  const audience =
    hooks?.audience === undefined
      ? undefined
      : audienceReach(policy, actor, hooks.audience.actors, query.purpose, (n) => {
          reachWork(db).judged += n;
        });
  const left = hooks?.left;
  let resolved: PreparedRead["resolved"];
  try {
    resolved = byIds
      ? undefined
      : snapshots
        ? resolvePrincipal(db, policy, actor, clear, left, audience !== undefined)
        : {
            reach: reachOf(db, policy, actor, clear, left, audience !== undefined),
            scopes: readableScopes(policy, actor),
          };
  } catch (e) {
    if (left !== undefined && e instanceof DbLockWaitError) throw new DeadlineMissError();
    throw e;
  }
  const reach = resolved?.reach;
  const scopes = resolved?.scopes ?? readableScopes(policy, actor);
  hooks?.mark?.("resolve");
  const core = !byIds && deps.retrieval?.pipeline === "core";
  const indexed =
    !byIds &&
    (hooks?.cap !== undefined || hooks?.viewing !== undefined) &&
    deps.retrieval?.pipeline === "index";
  const terms = queryTerms(query.text);
  const words = indexed ? wordTerms(query.text ?? "") : [];
  const searched = undefined;
  return {
    actor,
    query,
    only,
    hooks,
    requested,
    validAt,
    within,
    proposed,
    spellings,
    resolved,
    reach,
    scopes,
    core,
    indexed,
    terms,
    words,
    searched,
    clear,
    audience,
  };
}

export function decideRead(deps: PlaneDeps, prepared: PreparedRead): DecidedRead {
  const { db, policy, newId } = deps;
  const {
    actor,
    query,
    only,
    hooks,
    requested,
    validAt,
    within,
    proposed,
    spellings,
    resolved,
    reach,
    scopes,
    core,
    indexed,
    terms,
    words,
    searched,
    clear,
    audience,
  } = prepared;
  if (resolved !== undefined) confirmUnderLock(db, resolved);
  const at = accessTime(db, requested);
  const viewed = hooks?.viewedScopes;
  const rows = !withholdMarked(db)
    ? []
    : viewed !== undefined
      ? withholdRowsReached(db, viewed, [], undefined)
      : withholdRowsReached(db, scopes, grantHolders(policy, actor), within?.owner);
  const ownersHold = rows.length === 0 ? undefined : withheldFrom(rows, at);
  const own = eitherKept(ownersHold, clearanceFilter(policy, actor, query.purpose));
  const heard = audience === undefined ? undefined : heardAt(audience, at, ownersHold);
  const withheld = eitherKept(own, heard?.kept);
  const paused =
    within?.owner !== undefined &&
    within.owner !== actor.id &&
    rows.some((r) => r.target === "pause" && r.person === within.owner && inForce(r, at));
  const now =
    reach !== undefined
      ? reach.now(own, heard)
      : proposed !== undefined
        ? reachSome(db, policy, actor, spellings, ownersHold, clear, heard, viewed === undefined)
        : reachOne(db, policy, actor, only as string, ownersHold, clear);
  const live = () => now.live;
  const outOfReach = now.outOfReach;
  const match = now.restate(searched, query.text);
  const hitRank = new Map(match?.order.map((id, r) => [id, r]));
  const wholeOf = (items: readonly MemoryItem[]): MemoryItem[] => {
    const got = now.whole(items.filter((i) => i.content === undefined).map((i) => i.id));
    return items.map((i) => got.get(i.id) ?? i);
  };
  const narrowed = (): readonly MemoryItem[] =>
    within === undefined
      ? live()
      : (within.admitted === true
          ? wholeOf(
              live().filter(
                (i) => withinMatches(within, i) && !(paused && i.owner === within.owner),
              ),
            )
          : live()
        ).filter(
          (i) =>
            withinMatches(within, i) &&
            !(paused && i.owner === within.owner) &&
            (within.admitted === true
              ? evaluateRead(policy, actor, i, at, validAt).admitted
              : byIdCandidate(policy, actor, i, at, validAt)),
        );
  let listed: readonly MemoryItem[] | undefined;
  const pool = (): readonly MemoryItem[] => {
    listed ??= narrowed();
    return listed;
  };
  const planeLimit = hooks?.viewing === undefined ? fetchLimit(deps) : NO_FETCH_LIMIT;
  const left = hooks?.left;
  const limit = indexed && left !== undefined ? deadlineFetchLimit(planeLimit, left()) : planeLimit;
  const fetched = !indexed
    ? undefined
    : words.length === 0
      ? NOTHING_ASKED
      : indexCandidates(
          deps,
          within === undefined && now.lookup !== undefined
            ? lookupPool(now.lookup)
            : listPool(pool()),
          now.index?.scopes ?? scopes,
          words,
          limit,
          { at, validAt },
          wholeOf,
          (i) => evaluateRead(policy, actor, i, at, validAt).admitted,
          now.index === undefined ? clear : now.index.clear,
          now.index?.own,
        );
  const rankOf = new Map<string, number>();
  if (proposed !== undefined) {
    const askable = new Map(
      pool()
        .filter((i) => byIdCandidate(policy, actor, i, at, validAt))
        .map((i) => [i.id, i] as const),
    );
    proposed.forEach((p, r) => {
      const chosen = [p, p.toLowerCase(), p.toUpperCase()].find((s) => askable.has(s));
      if (chosen !== undefined && !rankOf.has(chosen)) rankOf.set(chosen, r);
    });
  }
  const candidates = wholeOf(
    only !== undefined
      ? pool().filter((i) => i.id === only && byIdCandidate(policy, actor, i, at, validAt))
      : proposed !== undefined
        ? pool().filter((i) => rankOf.has(i.id))
        : core
          ? wholeOf(pool()).filter((i) => matchesQuery(i, terms))
          : fetched !== undefined
            ? fetched.items
            : match
              ? pool().filter((i) => hitRank.has(i.id))
              : pool(),
  );
  hooks?.mark?.("fetch");

  const counts: Record<ReadCheck, number> = {
    scope: 0,
    grant: 0,
    excluded: 0,
    "not-active": 0,
    expired: 0,
    "outside-validity": 0,
  };
  const passed = candidates.flatMap((item) => {
    const decision = evaluateRead(policy, actor, item, at, validAt);
    counts[decision.check]++;
    return decision.admitted ? [{ item, decision }] : [];
  });
  hooks?.mark?.("filter");
  const byHit = passed
    .filter(({ item }) => !match?.share.has(item.id))
    .sort((a, b) => (hitRank.get(a.item.id) ?? 0) - (hitRank.get(b.item.id) ?? 0));
  const relevance = new Map<string, number>(match?.share);
  byHit.forEach(({ item }, r) => {
    relevance.set(item.id, 1 - r / byHit.length);
  });
  const decisionOf = new Map(passed.map(({ item, decision }) => [item.id, decision]));
  const timeLeft = (): boolean => left === undefined || left() > 0;
  const coreLimit = deps.retrieval?.pipeline === "core" ? deps.retrieval.limit : undefined;
  type Ranked = {
    item: MemoryItem;
    decision: ReturnType<typeof evaluateRead>;
    parts: Record<string, number>;
    total: number;
  };
  let walked = 0;
  let admitted: Ranked[];
  if (proposed !== undefined) {
    const inOrder = [...passed].sort(
      (a, b) => (rankOf.get(a.item.id) ?? 0) - (rankOf.get(b.item.id) ?? 0),
    );
    admitted = [];
    for (const [r, { item, decision }] of inOrder.entries()) {
      if (!timeLeft()) break;
      const relevance = 1 - r / inOrder.length;
      admitted.push({ item, decision, parts: { relevance }, total: relevance });
    }
    walked = admitted.length;
  } else if (core) {
    const kept: MemoryItem[] = [];
    for (const { item } of passed) {
      if (!timeLeft()) break;
      kept.push(item);
    }
    walked = kept.length;
    admitted = retrieve(kept, query.text, at, coreLimit).map(
      ({ item, components: parts, total }) => ({
        item,
        decision: decisionOf.get(item.id) as ReturnType<typeof evaluateRead>,
        parts,
        total,
      }),
    );
  } else {
    admitted = [];
    for (const { item, decision } of passed) {
      if (!timeLeft()) break;
      if (indexed) {
        const rest = scoreComponents(item, at, undefined);
        const hits = fetched?.hits.get(item.id) ?? 0;
        admitted.push({
          item,
          decision,
          parts: rest,
          total: totalFromHits(hits, words.length, rest),
        });
        continue;
      }
      const parts = scoreComponents(item, at, match ? relevance.get(item.id) : undefined);
      const total = Object.values(parts).reduce((a, b) => a + b, 0);
      admitted.push({ item, decision, parts, total });
    }
    walked = admitted.length;
  }
  if (!core && proposed === undefined) admitted.sort((a, b) => b.total - a.total);
  const cap = hooks?.cap;
  const kept = cap === undefined ? admitted : admitted.slice(0, cap);
  const shown = indexed
    ? kept.map((a) => ({
        ...a,
        parts: {
          ...termComponents(
            matchedTerms(a.item.content, words),
            words,
            sealableOn(db, a.item.scope),
          ),
          ...a.parts,
        },
      }))
    : kept;
  const rankCut = walked < passed.length;
  hooks?.observe?.({
    candidates: candidates.map((item) => ({
      item,
      decision: evaluateRead(policy, actor, item, at, validAt),
    })),
    ranked: admitted.map((a) => a.item.id),
    shown: shown.map((a) => a.item.id),
    indexed,
    words,
  });
  hooks?.report?.({
    fetched: candidates.length,
    admitted: passed.length,
    ranked: walked,
    fetchCut: fetched?.cut === true,
    fetchLimit: indexed ? limit : null,
    byDeadline: indexed && limit < planeLimit,
  });
  hooks?.mark?.("rank");

  let liveIds: Set<string> | undefined;
  const inLive = (itemId: string): boolean => {
    if (now.lookup !== undefined) return now.lookup.get(itemId) !== undefined;
    liveIds ??= new Set(live().map((i) => i.id));
    return liveIds.has(itemId);
  };
  const view = {
    policy,
    at,
    validAt,
    current: (itemId: string) =>
      reach === undefined || inLive(itemId) ? now.current(itemId) : undefined,
    ...(withheld === undefined ? {} : { withheld }),
  };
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
  const limited = core && coreLimit !== undefined;
  const deadlineCut = rankCut || (fetched?.cut === true && indexed && limit < planeLimit);
  const reason = formatReadReason(
    {
      returned: shown.length,
      candidates: candidates.length,
      filtered,
      outside_validity: counts["outside-validity"],
      not_active: counts["not-active"],
      expired: counts.expired,
      excluded: counts.excluded,
      ...(limited ? { cut: walked - admitted.length } : {}),
      out_of_reach: outOfReach,
    },
    compareTimestamps(validAt, at) === 0 ? undefined : validAt,
    only,
    within === undefined ? undefined : withinWords(within),
    within?.logOwner === true ? within.owner : undefined,
    cap === undefined
      ? undefined
      : {
          cut: shown.length < admitted.length ? { k: shown.length, of: admitted.length } : null,
          ...(proposed === undefined
            ? {}
            : { candidates: { proposed: proposed.length, admitted: passed.length } }),
          ...(fetched?.cut === true && limit > 0 ? { fetch: { limit } } : {}),
          ...(deadlineCut ? { deadline: { ranked: walked, fetched: candidates.length } } : {}),
          ...(hooks?.audience === undefined
            ? {}
            : { audience: { size: hooks.audience.size, digest: hooks.audience.digest } }),
        },
    query.purpose,
    hooks?.viewing,
  );
  const record = (): ReadResult => {
    const appended = appendEvent(db, {
      id: newId(),
      ts: at,
      op: "read",
      item_id: null,
      actor: actor.id,
      scope_from: null,
      scope_to: null,
      decision: "allow",
      reason,
      policy_id: readRuleId(policy, actor),
      item_ids: shown.map((a) => a.item.id),
      schema_version: UNLABELLED_VERSION,
    });
    const insert = db.prepare(
      "INSERT INTO explanations (read_id, rank, item_id, body) VALUES (?, ?, ?, ?)",
    );
    for (const e of explanations) insert.run(appended.id, e.rank, e.item_id, JSON.stringify(e));
    const result: ReadResult = {
      items: shown.map((a) => disclosedItem(actor, a.item, view)),
      explanations,
      filtered,
      event: { ...appended, reason: shownReadReason(appended.reason) },
    };
    const held =
      within?.held === true
        ? candidates.filter(
            (i) =>
              i.status === "candidate" &&
              i.owner === actor.id &&
              readableScope(policy, actor, i.scope) &&
              !isAsk(db, i),
          )
        : [];
    if (within?.origins === true)
      result.origins = itemOrigins(db, [...shown.map((a) => a.item), ...held]);
    if (within?.held === true) result.held = held.map((i) => disclosedItem(actor, i, view));
    return result;
  };
  return { at, requested, record };
}

export function accessTime(db: PlaneDeps["db"], at: string): string {
  const head = logHead(db);
  return head !== undefined && compareTimestamps(head, at) > 0 ? head : at;
}

interface HeadMark {
  max: string | undefined;
  withheld: boolean;
}
const heads = new WeakMap<PlaneDeps["db"], HeadMark>();

export function logHead(db: PlaneDeps["db"]): string | undefined {
  const o = projectionOverride(db)?.head;
  const mark = o ? o(db) : indexedHead(db);
  heads.set(db, mark);
  return mark.max;
}

function indexedHead(db: PlaneDeps["db"]): HeadMark {
  const row = db.prepare(HEAD_ROW_SQL).get();
  const trusted =
    row !== undefined && (Number(row.seq) === -1 || String(row.at_seq) === String(row.event_id));
  let head: ProjectionHead = trusted
    ? {
        seq: Number(row.seq),
        id: String(row.event_id),
        max: row.max_ts === null || row.max_ts === undefined ? undefined : String(row.max_ts),
        withheld: Number(row.withheld) === 1,
        items: 0,
        key: null,
        unkeyed: 0,
      }
    : { seq: -1, id: "", max: undefined, withheld: false, items: 0, key: null, unkeyed: 0 };
  const rows = db.prepare(EVENTS_AFTER_SQL).all(head.seq);
  for (const r of rows) head = headAfter(head, JSON.parse(String(r.body)) as MemoryEvent);
  if (head.seq >= 0) noteHead(db, head.seq);
  return { max: head.max, withheld: head.withheld };
}

export function withholdMarked(db: PlaneDeps["db"]): boolean {
  return heads.get(db)?.withheld === true;
}

export function storedExplanations(deps: PlaneDeps, actor: Actor, readId: string): Explanation[] {
  const { db } = deps;
  const row = db.prepare("SELECT op, actor FROM events WHERE id = ?").get(readId);
  if (row?.op !== "read") throw new UnknownReadError(readId);
  if (row.actor !== actor?.id) throw new ExplainDeniedError(readId);
  return db
    .prepare("SELECT body FROM explanations WHERE read_id = ? ORDER BY rank")
    .all(readId)
    .map((r) => JSON.parse(String(r.body)) as Explanation);
}
