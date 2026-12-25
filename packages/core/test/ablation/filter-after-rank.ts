// The filter-after-rank build (card PC17; the pre-registration's E9, table
// T11; docs/research/evaluation-plan.md, section 4): Plane.guard on the text
// index with one thing moved. The guard filters its candidates to what the
// asker may read and then ranks and cuts; this build ranks everything the
// question matches in the whole log, cuts to k, and only then filters. It is
// what a retriever with a post-filter does, and it answers "what does the
// order buy": a hidden item that ranks in the first k takes a slot nobody is
// shown (`slots`, `empty`), and the work grows with the items the asker may
// not read.
//
// TEST CODE ONLY. It lives under packages/core/test, no file of any package's
// sources reaches it (packages/bench/test/ablation-unreachable.test.ts), and it is no option of the plane.
//
// It is built from the guard's own parts so that it cannot differ in anything
// else: the asker's reach (resolvePrincipal), the tokeniser and the fetch
// (wordTerms, partitionsIn, fetchIndexed), the scores (scoreComponents,
// totalFromHits, termComponents), the read filter (reachable, the withhold
// and clearance predicates, evaluateRead), the deadline's rules
// (deadlineFetchLimit, the time read before each ranked item), what the asker
// is shown (visible.ts) and the read event with its explanation rows. What
// moves:
//
// - fetch: over every partition the log holds, not the asker's; the fetch's
//   limit is the plane's own, so past it a hidden item can also crowd out a
//   visible one before the ranking;
// - rank: every fetched item, then the cut to k;
// - filter: the k items of the cut, each judged as the guard judges it. One
//   it removes leaves its slot empty: `hidden` when the item is out of the
//   asker's reach (its scope and grants, a withhold, its clearance),
//   `not_live` when the asker reaches it and it is not active, past its ttl,
//   outside its validity window or under a grant that ended or names another
//   class.
//
// Stated, not hidden: it neither fetches more than k to allow for what the
// filter will remove nor goes back for more, as a product with a post-filter
// may, so its empty slots are the plain order's. It still resolves the asker's reach before the fetch,
// which a real post-filter would not need, so that its resolve stage is the
// guard's and the two differ in the order alone; and its event's candidate
// count is the whole log's matches, which the guard's reason never holds. It
// covers what the ablation runs: a question with a word to match, no
// narrowing, no external candidates, no sealed content (refused).
import { type Actor, InvalidCallError } from "../../src/actor.ts";
import { DbLockWaitError } from "../../src/db/db.ts";
import { appendEvent } from "../../src/events.ts";
import { grantHolders, itemsById, partitionsIn } from "../../src/items.ts";
import {
  GUARD_DEADLINE_ID,
  GUARD_FETCH_LIMIT_ID,
  GUARD_K_DEFAULT,
  GUARD_STAGES,
  type GuardCut,
  type GuardQuery,
  type GuardResult,
  type GuardStage,
  type GuardTimings,
} from "../../src/plane/guard.ts";
import { confirmUnderLock, resolvePrincipal } from "../../src/plane/principal.ts";
import { accessTime, deadlineFetchLimit, withholdMarked } from "../../src/plane/read.ts";
import { formatReadReason, shownReadReason } from "../../src/plane/read-reason.ts";
import { scoreComponents } from "../../src/plane/retrieve.ts";
import {
  fetchIndexed,
  matchedTerms,
  partitionOf,
  sealedIn,
  TEXT_INDEX_FETCH_DEFAULT,
  termComponents,
  totalFromHits,
  wordTerms,
} from "../../src/plane/text-index.ts";
import { withholdRowsReached } from "../../src/plane/withhold-table.ts";
import type { PlaneDeps } from "../../src/plane.ts";
import { clearanceFilter, clearSqlOf, eitherKept } from "../../src/policy/clearance.ts";
import { evaluateRead, type ReadCheck, reachable, readRuleId } from "../../src/policy/evaluate.ts";
import { withheldFrom } from "../../src/policy/withhold.ts";
import { type Explanation, type MemoryItem, UNLABELLED_VERSION } from "../../src/schema.ts";
import { compareTimestamps } from "../../src/time.ts";
import { disclosedGrantsUsed, disclosedItem } from "../../src/visible.ts";

/** What the build answers: a guard's result, and what the moved filter cost it. */
export interface AfterRankResult extends GuardResult {
  /** The first k of the ranking, each the item shown there, or null: a slot the filter emptied. */
  slots: (string | null)[];
  /** The slots the filter emptied, by why. */
  empty: { hidden: number; not_live: number };
  /** Every item ranked, in rank order, hidden ones included: what a post-filter's ranking holds. */
  order: string[];
}

/** The deadline passed before the log's lock was taken: nothing decided, nothing recorded. */
const missed = (timings: GuardTimings | null): AfterRankResult => ({
  items: [],
  explanations: [],
  filtered: 0,
  event: null,
  decision_id: null,
  policy_id: GUARD_DEADLINE_ID,
  timings,
  complete: false,
  cut: { rule: GUARD_DEADLINE_ID, stage: "lock", fetched: 0, ranked: 0 },
  slots: [],
  empty: { hidden: 0, not_live: 0 },
  order: [],
});

/** Plane.guard on the text index with the read filter moved after the ranking and the cut (see the module comment). */
export async function guardAfterRank(
  deps: PlaneDeps,
  actor: Actor,
  query: GuardQuery,
): Promise<AfterRankResult> {
  const { db, policy, newId, timer } = deps;
  const start = timer?.();
  const words = wordTerms(query.question);
  if (words.length === 0 || query.candidates !== undefined)
    throw new InvalidCallError(
      "the filter-after-rank build takes a question with a word to match and no candidates",
    );
  const k = query.k ?? GUARD_K_DEFAULT;
  const marks = new Map<GuardStage, number>();
  const mark = (stage: GuardStage) => {
    if (timer !== undefined) marks.set(stage, timer());
  };
  const deadline = query.deadline_ms;
  const left =
    deadline === undefined || timer === undefined || start === undefined
      ? undefined
      : () => deadline - (timer() - start);
  /** Each stage's time in the order this build runs them: the filter after the rank. */
  const timings = (): GuardTimings | null => {
    if (start === undefined) return null;
    const out = Object.fromEntries(GUARD_STAGES.map((s) => [s, 0])) as GuardTimings;
    let previous = start;
    for (const stage of ["resolve", "fetch", "rank", "filter", "record"] as const) {
      const end = marks.get(stage) ?? previous;
      out[stage] = Math.max(0, end - previous);
      previous = end;
    }
    return out;
  };

  const requested = query.at;
  const clear = clearSqlOf(policy, actor, query.purpose);
  let resolved: ReturnType<typeof resolvePrincipal>;
  try {
    resolved = resolvePrincipal(db, policy, actor, clear, left);
  } catch (e) {
    if (left !== undefined && e instanceof DbLockWaitError) return missed(timings());
    throw e;
  }
  mark("resolve");

  const decide = (): Omit<AfterRankResult, "timings"> => {
    confirmUnderLock(db, resolved);
    const at = accessTime(db, requested);
    const rows = withholdMarked(db)
      ? withholdRowsReached(db, resolved.scopes, grantHolders(policy, actor), undefined)
      : [];
    const withheld = eitherKept(
      rows.length === 0 ? undefined : withheldFrom(rows, at),
      clearanceFilter(policy, actor, query.purpose),
    );
    const now = resolved.reach.now(withheld);

    // Fetch: what the question matches in the whole log.
    const scopes = db
      .prepare("SELECT DISTINCT scope FROM item_counts ORDER BY scope")
      .all()
      .map((r) => String(r.scope));
    if (sealedIn(db, scopes).length > 0)
      throw new Error("the filter-after-rank build does not match sealed content");
    const planeLimit =
      deps.retrieval?.pipeline === "index"
        ? (deps.retrieval.fetch ?? TEXT_INDEX_FETCH_DEFAULT)
        : TEXT_INDEX_FETCH_DEFAULT;
    const limit = left === undefined ? planeLimit : deadlineFetchLimit(planeLimit, left());
    const got = fetchIndexed(
      db,
      partitionsIn(db, scopes, undefined).map(partitionOf).sort(),
      words,
      limit + 1,
      { at, validAt: requested },
    );
    const fetchCut = got[limit]?.live === true;
    const chosen = got.slice(0, limit);
    const hits = new Map(chosen.map((f) => [f.id, f.hits]));
    const whole = itemsById(db, [...hits.keys()]);
    const candidates = [...hits.keys()].sort().map((id) => whole.get(id) as MemoryItem);
    mark("fetch");

    // Rank: every candidate, whoever may read it, then the cut.
    const ranked: { item: MemoryItem; parts: Record<string, number>; total: number }[] = [];
    for (const item of candidates) {
      if (left !== undefined && !(left() > 0)) break;
      const parts = scoreComponents(item, at, undefined);
      const total = totalFromHits(hits.get(item.id) ?? 0, words.length, parts);
      ranked.push({ item, parts, total });
    }
    const walked = ranked.length;
    ranked.sort((a, b) => b.total - a.total);
    const top = ranked.slice(0, k);
    mark("rank");

    // Filter: only what is left after the cut.
    const counts: Record<ReadCheck, number> = {
      scope: 0,
      grant: 0,
      excluded: 0,
      "not-active": 0,
      expired: 0,
      "outside-validity": 0,
    };
    let hidden = 0;
    const slots = top.map((r) => {
      const inReach =
        reachable(policy, actor, r.item) && (withheld === undefined || !withheld(actor, r.item));
      if (!inReach) {
        hidden++;
        return null;
      }
      const decision = evaluateRead(policy, actor, r.item, at, requested);
      counts[decision.check]++;
      return decision.admitted ? { ...r, decision } : null;
    });
    const shown = slots.filter((s) => s !== null);
    const filtered =
      counts.excluded + counts["outside-validity"] + counts["not-active"] + counts.expired;
    mark("filter");

    // Record: the guard's own event and explanation rows for what it shows.
    const explanations: Explanation[] = shown.map(({ item, decision, parts, total }, i) => ({
      item_id: item.id,
      rank: i + 1,
      score: {
        total,
        components: {
          ...termComponents(matchedTerms(item.content, words), words, false),
          ...parts,
        },
      },
      policy_id: decision.policy_id,
      grants_used: disclosedGrantsUsed(policy, actor, item, decision.grants_used),
      validity: { at: requested, valid_from: item.valid_from, valid_to: item.valid_to },
      schema_version: 1 as const,
    }));
    const rankCut = walked < candidates.length;
    const byDeadline = limit < planeLimit;
    const cut: GuardCut | null = rankCut
      ? { rule: GUARD_DEADLINE_ID, stage: "rank", fetched: candidates.length, ranked: walked }
      : fetchCut
        ? {
            rule: byDeadline ? GUARD_DEADLINE_ID : GUARD_FETCH_LIMIT_ID,
            stage: "fetch",
            fetched: candidates.length,
            ranked: walked,
          }
        : null;
    const reason = formatReadReason(
      {
        returned: shown.length,
        candidates: candidates.length,
        filtered,
        outside_validity: counts["outside-validity"],
        not_active: counts["not-active"],
        expired: counts.expired,
        excluded: counts.excluded,
        out_of_reach: now.outOfReach,
      },
      compareTimestamps(requested, at) === 0 ? undefined : requested,
      undefined,
      undefined,
      undefined,
      {
        cut: top.length < ranked.length ? { k: shown.length, of: ranked.length } : null,
        ...(fetchCut && limit > 0 ? { fetch: { limit } } : {}),
        ...(rankCut || (fetchCut && byDeadline)
          ? { deadline: { ranked: walked, fetched: candidates.length } }
          : {}),
      },
      query.purpose,
    );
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
      item_ids: shown.map((s) => s.item.id),
      schema_version: UNLABELLED_VERSION,
    });
    const insert = db.prepare(
      "INSERT INTO explanations (read_id, rank, item_id, body) VALUES (?, ?, ?, ?)",
    );
    for (const e of explanations) insert.run(appended.id, e.rank, e.item_id, JSON.stringify(e));
    const view = {
      policy,
      at,
      validAt: requested,
      current: (id: string) => now.current(id),
      ...(withheld === undefined ? {} : { withheld }),
    };
    return {
      items: shown.map((s) => disclosedItem(actor, s.item, view)),
      explanations,
      filtered,
      event: { ...appended, reason: shownReadReason(appended.reason) },
      decision_id: appended.id,
      policy_id: appended.policy_id,
      complete: cut === null,
      cut,
      slots: slots.map((s) => s?.item.id ?? null),
      empty: { hidden, not_live: filtered },
      order: ranked.map((r) => r.item.id),
    };
  };

  const wait = left?.();
  if (wait !== undefined && !(wait > 0)) return missed(timings());
  let decided: Omit<AfterRankResult, "timings">;
  try {
    decided = db.transaction(decide, wait === undefined ? undefined : { waitMs: wait });
  } catch (e) {
    if (wait !== undefined && e instanceof DbLockWaitError) return missed(timings());
    throw e;
  }
  mark("record");
  return { ...decided, timings: timings() };
}
