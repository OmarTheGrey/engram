// Grant a facet: one act, many grants (card TW12, ADR 0063 decision 11; ADR
// 0034's amendment of 2026-12-06). A person's profile facts carry their facet
// in their content (card TW6), never on the grant, and grants stay one item
// at a time with a class and an expiry. So "grant my expertise to Sam" is
// two steps, each over Plane.changeGrants and nothing else:
//
// - The plan (planFacetGrant): the actor's own facts of the facet, as the
//   projection holds them now, each judged by exactly the checks the grant
//   change itself runs, in its order (judgeGrantChange, plane/grants.ts: the
//   pure gate evaluateGrantChange, an offboarding erasing the scope, and the
//   held-untrusted rule of card E2.15, which reads the log). So `will` and
//   `cannot` are the plane's own answer per item, with its rule: model,
//   compaction or external content (engram/write/grant), an item that held
//   such content or is built on one (engram/grant/held-untrusted), a
//   candidate in the owner's own person scope (engram/grant/candidate, card
//   TW3), a held item accepted alone (engram/grant/held-review), a grant
//   already there (engram/grant/unchanged). The plan itself appends no
//   event: it is a dry run, as `engram check` is for a write (a surface that
//   names a store folder runs the store's sweep and adoption first, as every
//   read does, and those may append their own events). Its `digest` names
//   it, so a surface can confirm exactly the plan its person read.
// - What the facet is (card TW12's review, finding 1): the facet as it
//   stands now. A fact closed at or before the plan's time (a `valid_to` at
//   or before `at`, such as the value a keyed write replaced, card TW7) is
//   left out unless the request asks for closed facts too
//   (`include_closed`), and then each is marked closed. A candidate is
//   listed, with the rule that refuses its grant.
// - Revoking a holder (finding 2): `revoke: <holder>` removes, from each fact
//   of the facet, every grant naming that holder, whatever its expiry, class
//   or mode, each fact one grant change through the same checks and its own
//   event; a fact that carries none is listed as refused under
//   engram/grant/unchanged, as a removal of a grant it lacks is.
// - The act (grantFacet): one Plane.changeGrants per planned item, in the
//   plan's order, each its own `update` event with its reason and policy id,
//   and each naming the version it was planned on, so an item that changed
//   between the plan and the act is refused under engram/grant/stale in the
//   same queue slot that would have granted it (ADR 0034's amendment of card
//   TW12): a grant is never made over text its owner did not see.
//
// What the card decided (docs/log/2026-12-06-tw12-decision-*.md):
// - A refused item does not stop the rest: each grant is its own consent to
//   one item, and the summary says, item by item, what was granted, what
//   was refused and under which rule. A thrown failure (a transient store
//   failure, which Plane.changeGrants rethrows after its deny event) stops
//   the act at that item; the summary names it and every planned item after
//   it as not attempted, and planning again finds what landed unchanged.
// - Nothing joins by itself: the act grants only the planned ids. A fact
//   filed under the facet after the plan, or after the act, is not granted;
//   the act's summary names those it found (`not_planned`) and a new plan
//   lists them for a new act of the owner's own. No standing rule is stored.
// - The actor is the owner: the plan lists only items the actor owns in a
//   scope it may read as a member, so it says nothing about anyone else's
//   items, and every reason in it is about the actor's own.
import { createHash } from "node:crypto";
import { z } from "zod";
import { type Actor, checkCall, InvalidCallError } from "../actor.ts";
import { parseItem, SEALED_PREFIX } from "../crypto/sealed.ts";
import { failureWords } from "../db/unavailable.ts";
import { valueList } from "../db/values.ts";
import { itemById, readableScopes } from "../items.ts";
import { canonicalJson } from "../model.ts";
import { judgeGrantChange } from "../plane/grants.ts";
import type { Plane, PlaneDeps } from "../plane.ts";
import { readableScope } from "../policy/evaluate.ts";
import { GRANT_CHANGE_ID } from "../policy/grants.ts";
import {
  Grant,
  JsonValue,
  type MemoryEvent,
  type MemoryItem,
  ProvenanceKind,
  Timestamp,
} from "../schema.ts";
import { compareTimestamps } from "../time.ts";
import { Facet, factOf } from "./facets.ts";

/** The most items one act grants: a plan larger than this is acted on in parts. */
export const FACET_GRANT_MAX = 500;

/** What a facet grant asks for: the facet, and the grants to add or remove on each of its items. */
export const FacetGrantRequest = z
  .strictObject({
    facet: Facet,
    add: z.array(Grant).optional(),
    remove: z.array(Grant).optional(),
    /** Remove every grant naming this holder from each fact, whatever its expiry, class or mode; alone, without add or remove. */
    revoke: z.string().min(1).optional(),
    /** Also take the facet's closed facts (valid_to at or before the time); absent or false, only the facet as it stands now. */
    include_closed: z.boolean().optional(),
  })
  .meta({
    description:
      "A facet grant (card TW12): the facet, and the grants to add or remove on each of the actor's own facts of it.",
  });
export type FacetGrantRequest = z.infer<typeof FacetGrantRequest>;

/** One item of a plan, as the plan read it. */
export const PlannedItem = z.strictObject({
  item_id: z.string(),
  version: z.int().positive(),
});
export type PlannedItem = z.infer<typeof PlannedItem>;

/** One item of the facet in a plan: what it is, and the plane's answer for it. */
export const FacetPlanEntry = z
  .strictObject({
    item_id: z.string(),
    version: z.int().positive(),
    scope: z.string(),
    key: z.string(),
    /** The fact's value, as its owner may read it; a surface that withholds content leaves it out. */
    value: JsonValue,
    kind: ProvenanceKind,
    status: z.enum(["active", "candidate", "retired"]),
    valid_from: Timestamp,
    valid_to: Timestamp.nullable(),
    /** Whether the fact was closed at the plan's time (its valid_to at or before it). */
    closed: z.boolean(),
    /** The rule the change would be decided under: engram/grant/change when it will be made, the refusal's rule otherwise. */
    policy_id: z.string(),
    /** The gate's reason, as the change's own event would carry it. */
    reason: z.string(),
  })
  .meta({
    description:
      "One fact of the facet in a facet grant's plan (card TW12): its id, version, scope, key and value, and the rule and reason the grant change would be decided under.",
  });
export type FacetPlanEntry = z.infer<typeof FacetPlanEntry>;

export const FacetGrantPlan = z
  .strictObject({
    /** The person whose facet it is: the actor. */
    person: z.string(),
    facet: Facet,
    at: Timestamp,
    add: z.array(Grant),
    remove: z.array(Grant),
    /** The holder whose every grant is removed, or null. */
    revoke: z.string().nullable(),
    /** Whether closed facts are taken too. */
    include_closed: z.boolean(),
    /** The items the act would change, in the order it changes them. */
    will: z.array(FacetPlanEntry),
    /** The items of the facet it would not change, each with the rule that refuses it. */
    cannot: z.array(FacetPlanEntry),
    counts: z.strictObject({
      will: z.int().nonnegative(),
      cannot: z.int().nonnegative(),
      /** The cannot list's count per rule. */
      by_rule: z.record(z.string(), z.int().positive()),
    }),
    /**
     * Sixteen hex characters naming this plan: the person, the facet, the
     * change, and each item's id and version with the rule it falls under.
     * The same facet planned again with nothing changed has the same digest.
     */
    digest: z.string(),
  })
  .meta({
    description:
      "A facet grant's plan (card TW12): the actor's own facts of the facet it will change, those it cannot with each rule, the counts and a digest naming the plan. The plan itself appends no event (a surface with a store folder runs its sweep and adoption first, which may).",
  });
export type FacetGrantPlan = z.infer<typeof FacetGrantPlan>;

/** The act: the request and the planned items, as the plan's `will` named them. */
export const FacetGrantAct = FacetGrantRequest.extend({
  planned: z.array(PlannedItem).min(1).max(FACET_GRANT_MAX),
}).meta({
  description:
    "A facet grant's act (card TW12): the request and the planned items, each with the version the plan read; an item at another version is refused under engram/grant/stale.",
});
export type FacetGrantAct = z.infer<typeof FacetGrantAct>;

/** What the act did with one planned item. */
export const FacetActEntry = z
  .strictObject({
    item_id: z.string(),
    /** The version it was planned on. */
    version: z.int().positive(),
    /**
     * granted: one allowed grant event; refused: one deny event, its rule
     * and reason; failed: the store failed after the gate allowed (a deny
     * event under engram/write/store-failure) and the act stopped there;
     * not_attempted: the act stopped before it.
     */
    outcome: z.enum(["granted", "refused", "failed", "not_attempted"]),
    event_id: z.string().nullable(),
    policy_id: z.string().nullable(),
    reason: z.string().nullable(),
    /** The item's version after the change, when it was granted and the actor may read it. */
    new_version: z.int().positive().nullable(),
  })
  .meta({
    description:
      "What a facet grant's act did with one planned item (card TW12): granted, refused, failed or not attempted, with its event.",
  });
export type FacetActEntry = z.infer<typeof FacetActEntry>;

export const FacetGrantDone = z
  .strictObject({
    person: z.string(),
    facet: Facet,
    at: Timestamp,
    /** One per planned item, in the plan's order. */
    entries: z.array(FacetActEntry),
    /** The facet's items the act did not change because the plane would refuse them now: the plan at the act's time, its cannot list. */
    skipped: z.array(FacetPlanEntry),
    /** The facet's items the act's own plan would grant that were not planned: filed after the plan, so not granted. */
    not_planned: z.array(FacetPlanEntry),
    counts: z.strictObject({
      granted: z.int().nonnegative(),
      refused: z.int().nonnegative(),
      failed: z.int().nonnegative(),
      not_attempted: z.int().nonnegative(),
      skipped: z.int().nonnegative(),
      not_planned: z.int().nonnegative(),
      /** The refused entries' count per rule. */
      refused_by_rule: z.record(z.string(), z.int().positive()),
    }),
    /** Why the act stopped before its last planned item, or null when it went through. */
    stopped: z.string().nullable(),
  })
  .meta({
    description:
      "What a facet grant's act did (card TW12): one entry per planned item, the facet's items it skipped with each rule, those filed after the plan and not granted, the counts, and why it stopped early, if it did.",
  });
export type FacetGrantDone = z.infer<typeof FacetGrantDone>;

/** The request, checked: a facet, and a change that adds or removes something, or a holder to revoke alone. */
function checkRequest(what: string, request: unknown): FacetGrantRequest {
  const parsed = FacetGrantRequest.safeParse(request);
  if (!parsed.success)
    throw new InvalidCallError(
      `${what}: ${parsed.error.issues.map((x) => `${x.path.join(".") || "request"}: ${x.message}`).join("; ")}`,
    );
  const r = parsed.data;
  const listed = (r.add?.length ?? 0) + (r.remove?.length ?? 0);
  if (r.revoke !== undefined && listed > 0)
    throw new InvalidCallError(
      `${what}: revoke removes every grant to its holder and is given alone, without add or remove`,
    );
  if (r.revoke === undefined && listed === 0)
    throw new InvalidCallError(`${what}: the change adds and removes nothing`);
  return r;
}

/** Whether `item` was closed at `at`: its validity ends at or before it. */
export const closedAt = (item: Pick<MemoryItem, "valid_to">, at: string) =>
  item.valid_to !== null && compareTimestamps(item.valid_to, at) <= 0;

/** The change a request makes on one item: its add and remove, or every grant `item` carries to the holder it revokes. */
function changeOn(
  r: FacetGrantRequest,
  item: MemoryItem | undefined,
): { add?: Grant[]; remove?: Grant[] } {
  if (r.revoke !== undefined) {
    const held = (item?.grants ?? []).filter((g) => g.to === r.revoke);
    // None held: a removal naming the holder, which the gate refuses as one the item lacks.
    return { remove: held.length > 0 ? held : [{ to: r.revoke, mode: "read" }] };
  }
  return {
    ...(r.add === undefined ? {} : { add: r.add }),
    ...(r.remove === undefined ? {} : { remove: r.remove }),
  };
}

const byKey = (a: FacetPlanEntry, b: FacetPlanEntry) =>
  a.scope < b.scope
    ? -1
    : a.scope > b.scope
      ? 1
      : a.key < b.key
        ? -1
        : a.key > b.key
          ? 1
          : compareTimestamps(a.valid_from, b.valid_from) ||
            (a.item_id < b.item_id ? -1 : a.item_id > b.item_id ? 1 : 0);

/**
 * The facet's items the actor may change the grants of: facts of `facet`
 * (card TW6's record) the actor owns, in a scope it may read as a member,
 * not retired. Anything else is not the actor's to grant by this act, and
 * the plan says nothing of it.
 */
function facetItems(
  deps: Pick<PlaneDeps, "db" | "policy">,
  actor: Actor,
  facet: string,
  at: string,
  includeClosed: boolean,
) {
  // The actor's own items by the owner index (card GV59d2); sealed content
  // shows no facet, so it is opened and judged below as every row is.
  const { db, policy } = deps;
  const facetIs =
    db.dialect === "postgres"
      ? `(CAST(CAST(body AS json) #> '{content,facet}' AS text) = ? OR strpos(body, '"content":"${SEALED_PREFIX}') > 0)`
      : `(json_extract(body, '$.content.facet') = ? OR instr(body, '"content":"${SEALED_PREFIX}') > 0)`;
  const rows = db
    .prepare(
      `SELECT body FROM items WHERE owner = ? AND scope IN ${valueList(db)} AND class = 'semantic' AND status <> 'retired' AND ${facetIs} ORDER BY id`,
    )
    .all(
      actor.id,
      JSON.stringify(readableScopes(policy, actor)),
      db.dialect === "postgres" ? JSON.stringify(facet) : facet,
    );
  return rows
    .map((r) => parseItem(db, r.body))
    .filter((i) => {
      if (!includeClosed && closedAt(i, at)) return false;
      const f = factOf(i);
      return f.ok && f.fact.facet === facet;
    });
}

function entryOf(
  deps: Pick<PlaneDeps, "db" | "policy">,
  actor: Actor,
  item: MemoryItem,
  r: FacetGrantRequest,
  at: string,
): FacetPlanEntry {
  const f = factOf(item);
  if (!f.ok) throw new Error(`facet grant: item ${item.id} is no fact`);
  const d = judgeGrantChange(deps, actor, item.id, item, changeOn(r, item), at, {
    version: item.version,
  });
  return {
    item_id: item.id,
    version: item.version,
    scope: item.scope,
    key: f.fact.key,
    value: f.fact.value,
    kind: item.provenance.kind,
    status: item.status,
    valid_from: item.valid_from,
    valid_to: item.valid_to,
    closed: closedAt(item, at),
    policy_id: d.policy_id,
    reason: d.reason,
  };
}

const digestOf = (plan: Omit<FacetGrantPlan, "digest" | "counts" | "at">) =>
  createHash("sha256")
    .update(
      canonicalJson({
        person: plan.person,
        facet: plan.facet,
        add: plan.add,
        remove: plan.remove,
        revoke: plan.revoke,
        include_closed: plan.include_closed,
        will: plan.will.map((e) => [e.item_id, e.version]),
        cannot: plan.cannot.map((e) => [e.item_id, e.version, e.policy_id]),
      }),
    )
    .digest("hex")
    .slice(0, 16);

const countBy = (entries: readonly { policy_id: string | null }[]) => {
  const out: Record<string, number> = {};
  for (const e of entries) if (e.policy_id !== null) out[e.policy_id] = (out[e.policy_id] ?? 0) + 1;
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => (a < b ? -1 : 1)));
};

/**
 * The plan of a facet grant by `actor` at `at`: every fact of the facet the
 * actor owns and may read as a member, each judged by the checks the grant
 * change runs, in order, without committing anything; `will` in the order
 * the act changes them (scope, key, start, id), `cannot` likewise, each with
 * its rule and reason; closed facts only when the request asks for them.
 * Appends no event itself. An invalid actor, time or request
 * is refused with InvalidCallError before the log is read.
 */
export function planFacetGrant(
  deps: Pick<PlaneDeps, "db" | "policy">,
  actor: Actor,
  request: FacetGrantRequest,
  at: string,
): FacetGrantPlan {
  checkCall(actor, at, "planFacetGrant");
  const r = checkRequest("planFacetGrant", request);
  const entries = facetItems(deps, actor, r.facet, at, r.include_closed === true)
    .map((i) => entryOf(deps, actor, i, r, at))
    .sort(byKey);
  const will = entries.filter((e) => e.policy_id === GRANT_CHANGE_ID);
  const cannot = entries.filter((e) => e.policy_id !== GRANT_CHANGE_ID);
  const body = {
    person: actor.id,
    facet: r.facet,
    add: r.add ?? [],
    remove: r.remove ?? [],
    revoke: r.revoke ?? null,
    include_closed: r.include_closed === true,
    will,
    cannot,
  };
  return {
    ...body,
    at,
    counts: { will: will.length, cannot: cannot.length, by_rule: countBy(cannot) },
    digest: digestOf(body),
  };
}

/**
 * The act of a facet grant by `actor` at `at`: one Plane.changeGrants per
 * planned item, in the order given, each naming the version it was planned
 * on (engram/grant/stale when the item moved on), each its own event. A
 * refused item does not stop the rest; a thrown failure stops the act at
 * that item, and the summary says so. The summary also carries the plan at
 * the act's time: what the plane would refuse now (`skipped`), and what it
 * would grant that was not planned (`not_planned`, never granted by this
 * act). An invalid actor, time or request (no planned item, more than
 * FACET_GRANT_MAX, an id twice, or a planned item that is the actor's own at
 * its planned version and no fact of the facet, so it was never in a plan of
 * it) is refused with InvalidCallError before anything is written.
 */
export async function grantFacet(
  plane: Pick<Plane, "changeGrants">,
  deps: Pick<PlaneDeps, "db" | "policy">,
  actor: Actor,
  request: FacetGrantAct,
  at: string,
): Promise<FacetGrantDone> {
  checkCall(actor, at, "grantFacet");
  const parsed = FacetGrantAct.safeParse(request);
  if (!parsed.success)
    throw new InvalidCallError(
      `grantFacet: ${parsed.error.issues.map((x) => `${x.path.join(".") || "request"}: ${x.message}`).join("; ")}`,
    );
  const { planned, ...rest } = parsed.data;
  const r = checkRequest("grantFacet", rest);
  const ids = new Set<string>();
  for (const p of planned) {
    if (ids.has(p.item_id))
      throw new InvalidCallError(`grantFacet: item ${p.item_id} is planned twice`);
    ids.add(p.item_id);
    // A planned item the actor owns and reads, at the version planned, is the
    // same text the plan judged; if that text is no fact of the facet, no
    // plan of the facet named it. Anything else (unknown, hidden, someone
    // else's, moved on) is the plane's to answer, item by item.
    const now = itemById(deps.db, p.item_id);
    if (
      now !== undefined &&
      now.owner === actor.id &&
      now.version === p.version &&
      readableScope(deps.policy, actor, now.scope)
    ) {
      const f = factOf(now);
      if (!f.ok || f.fact.facet !== r.facet)
        throw new InvalidCallError(
          `grantFacet: item ${p.item_id} at version ${p.version} is no fact of facet ${r.facet}: plan the facet and act on its plan`,
        );
    }
  }
  // The plan at the act's time, before any change: what the act skips and why.
  const now = planFacetGrant(deps, actor, r, at);
  const skipped = now.cannot.filter((e) => !ids.has(e.item_id));
  const notPlanned = now.will.filter((e) => !ids.has(e.item_id));

  const entries: FacetActEntry[] = [];
  let stopped: string | null = null;
  for (const p of planned) {
    if (stopped !== null) {
      entries.push({
        ...p,
        outcome: "not_attempted",
        event_id: null,
        policy_id: null,
        reason: null,
        new_version: null,
      });
      continue;
    }
    let result: Awaited<ReturnType<Plane["changeGrants"]>>;
    try {
      // A revoke removes the grants to its holder the fact carries now; at
      // another version the gate refuses it as stale before reading them.
      const change = changeOn(r, itemById(deps.db, p.item_id));
      result = await plane.changeGrants(actor, p.item_id, change, at, { version: p.version });
    } catch (e) {
      stopped = `the grant change of item ${p.item_id} failed: ${failureWords(e)}; the act stopped there, and planning again shows what was granted`;
      entries.push({
        ...p,
        outcome: "failed",
        event_id: null,
        policy_id: null,
        reason: failureWords(e),
        new_version: null,
      });
      continue;
    }
    const e: MemoryEvent = result.event;
    entries.push({
      ...p,
      outcome: result.decision === "allow" ? "granted" : "refused",
      event_id: e.id,
      policy_id: e.policy_id,
      reason: e.reason,
      new_version: result.item?.version ?? null,
    });
  }
  const of = (o: FacetActEntry["outcome"]) => entries.filter((e) => e.outcome === o).length;
  return {
    person: actor.id,
    facet: r.facet,
    at,
    entries,
    skipped,
    not_planned: notPlanned,
    counts: {
      granted: of("granted"),
      refused: of("refused"),
      failed: of("failed"),
      not_attempted: of("not_attempted"),
      skipped: skipped.length,
      not_planned: notPlanned.length,
      refused_by_rule: countBy(entries.filter((e) => e.outcome === "refused")),
    },
    stopped,
  };
}
