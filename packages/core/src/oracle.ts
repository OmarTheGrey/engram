// The invariant oracles: what a policy permits, written independently of any
// Plane and of the evaluator (no import from src/policy). Part of the
// lead-owned invariants file (docs/conventions/testing.md): changes need a
// second reviewer and a `decision` log entry. They encode ADR 0006 as amended,
// and decision D4 of the review fix pass for who may write; one commitment
// awaits the lead's confirmation: an item in `org` scope is readable through
// scope only by an actor whose memberships include "org".
//
// The formulations differ from the evaluator's on purpose (finding R5-11): a
// pattern is matched by comparing the actor id's leading characters, not by
// startsWith, and grants are judged by enumerating what is allowed. Both sides
// compare timestamps through core's one helper (decision D7), which has its
// own tests at nanosecond boundaries (test/unit/time.test.ts).
//
// Retention (card E2.4, ADR 0025) adds three readings: an item past its ttl
// is not readable (`pastTtl`, judged as a duration rather than by adding the
// ttl as the evaluator does), a model, compaction or tool write may not
// restate content an event retired in its scope (compared by the oracle's own
// normal form, `sameContent`, not core's hash: finding P4-9), and which items
// a budget overage evicts (`budgetVictims`).
//
// Promotion (card E2.5, ADR 0026) adds `promotionPermitted`: reach, expiry,
// the source of a widening, duplicates, reviewers (authors included) and the
// evidence a landing promotion needs, all judged from the oracle's own
// replay of the events with its own strict content reading
// (`sameStrictContent`); the landed item is judged by `writeForbidden` like
// any write.
//
// Replay admission (card D3 review, D3-5) gives `promotionPermitted` an
// optional replay: a procedural candidate lands only with one, judged by the
// oracle's own reading. The replay names the source and the strict hash of
// its content (the plane's hash, content-hash.ts: a hash is a contract to
// match, not a reading to re-derive); its induction tasks are exactly the
// tasks of the source's distill ref, by the session index the plane was
// given, and none is replayed; it is presented by a user-sourced actor; it
// names the registered threshold 2/3, the registered seeds 1, 2 and 3, and
// exactly replay_n held-out tasks; and
// its own count (a task passes when its rewards with the candidate sum to at
// least two thirds of its runs and to no less than its rewards without it,
// the lead's answers of 2026-11-22) meets replay_k.
//
// Where it lives (card E9.5): moved from packages/core/test/property/ into
// core's source, unchanged, so the twin dogfood's violation report
// (src/dogfood.ts) can judge a member's log with the same oracle; the old
// path re-exports this file, so every test imports it as before. It is not
// exported from core's index: a surface makes no decision with it (AGENTS.md
// rule 1). Card E9.5 adds the oracle's own replay of a log (`replayEvent`)
// and its reading of who may change what an item's grants admit
// (`grantsChanged`, `priorVersion`, `grantChangeProblem`; ADR 0034,
// decision 6) and `withinValidity`, at the end of the file.
//
// The approval queue (card E2.19; a `decision` log entry records the
// change) adds `approvalAdmits` to `promotionPermitted`, read only when the
// policy has an approval block: a review lands by an approver the target's
// route names, and never once the version's request expired or was refused.
//
// Trust floors (card E2.11, ADR 0040; a `decision` log entry records the
// change) add invariant 8's readings, at the end of the file: under
// trust.unattested_floor no allowed write records a kind more trusted than
// its actor attests (`floorProblem`), and under trust.protect_trusted no
// allowed write or budget eviction by a less trusted source changes or
// removes a more trusted active item unless its owner acted as user
// (`protectionProblem`). `writeForbidden` judges a sourceless writer at the
// least trusted kind when the floor is on, and `budgetVictims` takes the
// items an eviction may choose. Trust is ranked by the oracle's own `TRUST`.
//
// Consent (card E9.12; a `decision` log entry records the change) adds
// `consentForbids` and `phraseOf`, at the end of the file: no allowed write
// may record content an active opt-out of the person scope covers, nor make
// such content live again. They are not read by `writeForbidden`, so
// invariant 2 is unchanged; the acceptance property
// (test/property/consent.test.ts) judges the Plane by them. Card TW40 (a
// `decision` log entry records it) adds `declaredConsentForbids`, the same
// reading over the opt-outs a person declared, which that property's runs
// with declarations judge the Plane by too.
//
// Withholds (card TW11, ADR 0069; a `decision` log entry records the
// change) add `keptBack`, at the end of the file: no read returns an item to
// a reader other than its owner while a withhold the caller saw set, and
// not lifted, covers it at the read's access time. It is not read by
// `readable`, so invariant 1's own draws are unchanged; its own test
// (invariant 1 with withholds) judges the Plane by both.
//
// The grant cap (card E2.21, ADR 0034, decisions 3 and 6; a `decision` log
// entry records the change) adds `expiryCapProblem`: under grants.expiry_cap
// on, every grant a write or grant change adds (all of a new item's) names the
// item's class, is live at the event and expires no more than 365 days after
// it, judged as a count of whole seconds and then the fraction, not by adding
// the cap as the evaluator does. `writeForbidden` applies it when its caller
// names the landing (`at`, and the version before); a promotion's new version
// is never named so, since decision 6 exempts it.
//
// Provenance across rewrites (card E2.15; a `decision` log entry records the
// change): `effectiveKind` caps an `import` source at the least trusted of
// `import`, the item's claim and the version before, as Plane.write records
// it, and `floorProblem` does not judge a close (`isClose`), which keeps the
// provenance of the version it closes. `grantChangeProblem` already forbade
// a grant on an item that held untrusted content; the plane now refuses one.
//
// The content guards (card E2.16, ADR 0039; a `decision` log entry records
// the change) add `guardOutcome`, at the end of the file: under a policy's
// content_guards, a write whose content or provenance ref holds a form the
// oracle knows (an AWS access key id for the secrets guard, a Luhn-valid card
// number for the pii guard) is denied by a guard in block and held by one in
// review, content above max_content_bytes is denied, and a rewrite of an
// active version that keeps scope, class, content and ref and adds no grant
// is not judged again. `writeForbidden` reads its deny when the landing is
// named; invariant 2's guard test reads its hold.
//
// Held items with live grants (card E9.9b; review E99-2 of card E9.9, ADR
// 0049 decision 5 and its amendment of 2026-12-01; a `decision` log entry
// records the change): the owner's acceptance in `promotionPermitted` does
// not stand for an item that carries a live grant at the acceptance and that
// a content guard (`guardOutcome`) or the injection screen (`screenHolds`,
// at the end of the file) holds; such an item lands only through a reviewer
// who does not own it. `screenHolds` knows one form the screen holds for
// every kind (an ignore-previous instruction), so, as with the guards, the
// reading is a necessary condition only.
//
// Accept, then grant (card E9.9c; review E99B-1 of card E9.9b, ADR 0049
// decision 5 and its amendment proposed by card E9.9c; a `decision` log entry
// records the change) adds `acceptedHoldProblem`, at the end of the file: an
// allowed grant change may not add a grant live at its time to an item that
// is active, whose last activation in the oracle's own replay was its
// owner's acceptance (the rule `engram/promote/owner-person`, named by its
// string), and that a content guard (`guardOutcome`) or the injection screen
// (`screenHolds`) holds or denies as the change would leave it. A necessary
// condition only, as the two readings are.
//
// Landings (card E9.17, the Knowledge dogfood; a `decision` log entry records
// the change) add `landingProblem`, at the end of the file, for the dogfood
// report: an allowed write, update or promotion may not leave an item in a
// scope whose write rule does not admit its recorded source or its class, nor
// model, compaction or external content outside person scope; and may not
// leave an item active in a scope whose rule requires review, except as a
// promotion by a reviewer: the owner accepting in their own person scope
// (ADR 0049), or a member of the target who neither owns the item nor wrote
// any version its lineage reaches (ADR 0026). The log records an actor's id
// and not its source, so the reviewer's source is not judged: a necessary
// condition only. It is not read by `writeForbidden` or `promotionPermitted`,
// so no invariant changes. Its known gaps, each a refusal of the plane it
// does not flag (test/property/knowledge-landings.test.ts drives the real
// Plane under the Knowledge profile and pins the rest): an approver refused
// only for its source; an approver refused as a confirmer, who restated the
// content in the item's scope (ADR 0026, P5-16), since an in-place
// promotion's lineage does not name the confirming item; and review in a
// scope whose rule does not require it (under the Knowledge profile, person
// outside ADR 0049's acceptance, and role), where the plane still needs a
// reviewer for a candidate or a widening but `landingProblem` judges nothing.
// The same card makes `grantChangeProblem` refuse a grant change only on a
// retired item, as the plane does (`evaluateGrantChange`): a candidate's
// grants may change, and the oracle had counted that as a violation.
//
// A grant waits for acceptance (card TW3, ADR 0034's and ADR 0049's
// amendments of 2026-12-05; a `decision` log entry records the change):
// `grantChangeProblem` also refuses a grant change that adds a grant live at
// its time to a candidate in its owner's own person scope (a person scope
// whose id is the item's owner), whatever its class, as the plane refuses it
// under every policy (`engram/grant/candidate`). A candidate in a shared
// scope still takes a grant (card E9.17's Knowledge flow), and a removal is
// never a problem.
//
// A write that changes nothing raises nothing (card TW61, ADR 0004's
// amendment of 2026-12-05; a `decision` log entry records the change) adds
// `contentKindProblem`, after `isClose`: an allowed write, update or
// promotion may not record its item at a kind more trusted than the first
// allowed version of the same id that held the same words recorded
// (`sameWords`, the oracle's merging reading with punctuation aside; the
// review fix pass of the card made the floor the first speaker's). The dogfood report counts it as a violation
// and the stateful model judges every step by it. It is not read by
// `writeForbidden` or `floorProblem`, so invariants 2 and 8 are unchanged: the
// plane only lowers a kind by it.
//
// Card TW16 (ADR 0053 as card TW16 amends it) adds `askProblem`, read by
// `grantChangeProblem` for the one write the write gate never sees: a
// question asked of a person (`engram/ask/open`), written by the asker into
// the person's scope. It is judged by its own shape, with the oracle's own
// reading of the policy: a candidate of kind `external`, held in the log
// alone (no store ref), carrying no grant and no lineage, owned by the person
// whose scope holds it, written by the actor its provenance names, under a
// policy whose approval block routes that person scope to its owner.
// Everything else the oracle judges is unchanged: no other event carries the
// rule.
import type { Actor } from "./actor.ts";
import { strictContentHash } from "./content-hash.ts";
import { personContentProblem } from "./distill/person-content.ts";
import type { Grant, MemoryEvent, MemoryItem, Policy } from "./schema.ts";
import { compareTimestamps } from "./time.ts";

const level = (scope: string) => (scope === "org" ? "org" : scope.split(":")[0]);

/** Exact principal, or a trailing `*` standing for any rest of the id. */
export function patternCovers(pattern: string, actorId: string): boolean {
  const star = pattern.indexOf("*");
  if (star === -1) return pattern === actorId;
  const head = pattern.slice(0, star);
  return actorId.length >= head.length && actorId.slice(0, head.length) === head;
}

const wholeSeconds = (ts: string) => Date.parse(`${ts.slice(0, 19)}Z`) / 1000;
const fractionOf = (ts: string) => /\.(\d+)Z$/.exec(ts)?.[1] ?? "";

/**
 * Is `item` past its ttl at `at` (ADR 0025)? The ttl is the smaller of the
 * item's own and its retention rule's (level and class); none means never.
 * Judged as a duration, not by adding: `at` minus `valid_from` is at least
 * the ttl. Whole seconds decide unless they tie with the ttl, and then the
 * fractions do, compared digit by digit.
 */
export function pastTtl(policy: Policy, item: MemoryItem, at: string): boolean {
  // Hand-built policies and items in the oracle's own tests may leave these out.
  const rule = (policy.retention ?? []).filter(
    (r) => r.scope === level(item.scope) && r.class === item.class,
  )[0];
  const ttls = [item.ttl ?? null, rule ? rule.ttl : null].filter((t): t is number => t !== null);
  if (ttls.length === 0) return false;
  const gap = wholeSeconds(at) - wholeSeconds(item.valid_from) - Math.min(...ttls);
  if (gap !== 0) return gap > 0;
  const [fa, fv] = [fractionOf(at), fractionOf(item.valid_from)];
  const width = Math.max(fa.length, fv.length);
  return fa.padEnd(width, "0") >= fv.padEnd(width, "0");
}

/**
 * Invariant 1: may `actor` see `item` at time `at` under `policy`? Not when
 * it is past its ttl: lifecycle is an admissibility axis (ADR 0025), so an
 * expired item is out before any sweep retires it.
 */
export function readable(policy: Policy, actor: Actor, item: MemoryItem, at: string): boolean {
  if (pastTtl(policy, item, at)) return false;
  const row = policy.read.matrix.filter((r) => r.reader === actor.level);
  const levels = row[0]?.may_read ?? [];
  const byScope =
    actor.memberships.indexOf(item.scope) !== -1 && levels.some((l) => l === level(item.scope));
  if (byScope) return true;
  if (!policy.read.honour_grants) return false;
  for (const g of item.grants) {
    if (!patternCovers(g.to, actor.id)) continue;
    if (g.class !== undefined && g.class !== item.class) continue;
    if (g.expires !== undefined && !(compareTimestamps(at, g.expires) < 0)) continue;
    return true;
  }
  return false;
}

/**
 * A grant the gate accepts (decision D4): it names a class and an expiry, and
 * its `to` is a principal without `*`, or `<kind>:<prefix>*` with a non-empty
 * prefix and the `*` only at the end.
 */
export function grantAllowed(g: Grant): boolean {
  if (g.class === undefined || g.expires === undefined) return false;
  const stars = g.to.split("*").length - 1;
  if (stars === 0) return true;
  if (stars > 1 || !g.to.endsWith("*")) return false;
  const colon = g.to.indexOf(":");
  return colon > 0 && g.to.length - 1 - (colon + 1) > 0;
}

/** Two grants alike in every field, the expiries compared as instants (card E9.4). */
export function grantsAlike(a: Grant, b: Grant): boolean {
  if (a.to !== b.to || a.class !== b.class || a.mode !== b.mode) return false;
  if (a.expires === undefined || b.expires === undefined) return a.expires === b.expires;
  return compareTimestamps(a.expires, b.expires) === 0;
}

/**
 * The provenance kind the plane evaluates: the harness's source when it sets
 * one; otherwise, when the policy's trust.unattested_floor is on (card
 * E2.11), the least trusted kind, else what the item claims. An `import`
 * source is capped (card E2.15): the least trusted, by `TRUST`, of `import`,
 * the kind the item claims and the kind of `before`, the version of its id
 * before the write, when the caller names it.
 */
export const effectiveKind = (
  actor: Actor,
  item: MemoryItem,
  policy?: Policy,
  before?: MemoryItem,
): MemoryItem["provenance"]["kind"] => {
  if (actor.source === "import") {
    const kinds = [item.provenance.kind, ...(before ? [before.provenance.kind] : [])];
    return kinds.reduce<MemoryItem["provenance"]["kind"]>(
      (worst, k) => (TRUST.indexOf(k) > TRUST.indexOf(worst) ? k : worst),
      "import",
    );
  }
  return (
    actor.source ??
    (policy?.trust?.unattested_floor === "on" ? leastTrustedKind() : item.provenance.kind)
  );
};

/**
 * Invariant 2: does the policy forbid `item`'s class or source in its scope,
 * or forbid `actor` from writing it there? A non-member of the item's scope
 * may not write it, and no write may carry a grant the gate refuses, nor any
 * grant on model or compaction content (decision D4). Model and compaction
 * content may not land outside person scope (source isolation, ADR 0004 and
 * 0007): ADR 0004 lets it leave only through a gate pass, a promotion, which
 * no write is, and no policy field lifts the rule, so no policy allows it.
 * A model, compaction or tool write may not restate the content of an item
 * that an allowed retire or evict event retired in the same scope (ADR 0025,
 * review finding P4-3); `retiredByEvent` lists those items. A write may not
 * carry one grant twice (card E9.4, review finding M1 of PR #44): two grants
 * are one when every field matches, the expiry as an instant. With `landing`
 * (the write's time, and the version of its id before it, none for a new
 * item), the grant cap is judged too (`expiryCapProblem`, card E2.21), and
 * so is the content-guard stage's deny (`guardOutcome`, card E2.16).
 */
export function writeForbidden(
  policy: Policy,
  actor: Actor,
  item: MemoryItem,
  retiredByEvent: readonly MemoryItem[] = [],
  landing?: { at: string; before?: MemoryItem },
): boolean {
  if (!actor.memberships.some((m) => m === item.scope)) return true;
  const kind = effectiveKind(actor, item, policy, landing?.before);
  const untrusted = kind === "model" || kind === "compaction" || kind === "external";
  const relearns = untrusted || kind === "tool";
  if (
    relearns &&
    retiredByEvent.some(
      (p) =>
        p.status === "retired" && p.scope === item.scope && sameContent(p.content, item.content),
    )
  )
    return true;
  if (item.grants.length > 0 && untrusted) return true;
  if (!item.grants.every(grantAllowed)) return true;
  if (item.grants.some((g, i) => item.grants.slice(0, i).some((h) => grantsAlike(g, h))))
    return true;
  if (untrusted && level(item.scope) !== "person") return true;
  if (landing && expiryCapProblem(policy, landing.before, item, landing.at) !== undefined)
    return true;
  // The content guards (card E2.16): read only with the landing named, since
  // whether a rewrite is judged again depends on the version before it.
  if (landing && guardOutcome(policy, item, landing.before) === "deny") return true;
  const rule = policy.write.find((r) => r.scope === level(item.scope));
  if (!rule) return false;
  // An import source's cap lowers the kind recorded, never what the rule
  // admits: the attested `import` must be admitted too (card E2.15).
  return (
    rule.forbidden_classes.includes(item.class) ||
    !rule.allowed_sources.includes(kind) ||
    (actor.source === "import" && !rule.allowed_sources.includes("import"))
  );
}

/**
 * Do two contents read the same? Written apart from core's content-hash.ts:
 * text code point by code point, dropping default-ignorable code points
 * (and the Hangul fillers by name) after NFKC, NFKC again, lower case, words
 * joined by one space; objects key
 * by key in sorted order, arrays in order, every string read as text; and
 * text never equals an object.
 */
/** Code points that render as nothing, named one by one besides the property. */
const IGNORABLE: ReadonlySet<string> = new Set(["\u3164", "\u115F", "\u180E", "\u200B", "\uFEFF"]);

export function sameContent(a: unknown, b: unknown, words = false): boolean {
  const text = (s: string) =>
    [...s.normalize("NFKC")]
      .filter((ch) => !IGNORABLE.has(ch) && !/^\p{Default_Ignorable_Code_Point}$/u.test(ch))
      .join("")
      .normalize("NFKC")
      .toLowerCase()
      .split(words ? /[\s\p{P}]+/u : /\s+/)
      .filter((w) => w !== "")
      .join(" ");
  if (typeof a === "string" || typeof b === "string")
    return typeof a === "string" && typeof b === "string" && text(a) === text(b);
  if (Array.isArray(a) || Array.isArray(b))
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((x, i) => sameContent(x, b[i], words))
    );
  if (a && b && typeof a === "object" && typeof b === "object") {
    const ka = Object.keys(a).sort();
    const kb = Object.keys(b).sort();
    return (
      ka.join("\u0000") === kb.join("\u0000") &&
      ka.every((k) =>
        sameContent((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], words),
      )
    );
  }
  return a === b;
}

/**
 * Do two contents hold the same words (card TW61's review fix pass)? As
 * `sameContent`, with every punctuation mark (Unicode category P) read as a
 * space as well: a trailing period or an added comma is no new words.
 */
export const sameWords = (a: unknown, b: unknown): boolean => sameContent(a, b, true);

/**
 * Invariant 5: what a budget check must do to `active`, the active items of
 * one scope and class: nothing at or under `budget`; over it, `ask` for a
 * manual rule, else the ids to evict, worst first, chosen one at a time:
 * for recency the item changed least recently (`lastChanged`, the seq of
 * its last changing event, -1 when unknown), for utility the item fewest
 * reads returned (`reads`), then the least recently changed; the lower id
 * breaks what is left. `protect`, the item a write just landed, counts but
 * is never chosen (review finding P4-1). The caller leaves items past their
 * ttl out of `active` (P4-2). `eligible`, when given, is what an eviction may
 * choose (trust.protect_trusted, card E2.11): the others count but are never
 * chosen, so fewer victims than the overage are named when too few qualify.
 */
export function budgetVictims(
  eviction: Policy["retention"][number]["eviction"],
  budget: number,
  active: readonly MemoryItem[],
  lastChanged: ReadonlyMap<string, number>,
  reads: ReadonlyMap<string, number>,
  protect?: string,
  eligible: (item: MemoryItem) => boolean = () => true,
): string[] | "ask" {
  if (active.length <= budget) return [];
  if (eviction === "manual") return "ask";
  const key = (i: MemoryItem): number[] => {
    const changed = lastChanged.get(i.id) ?? -1;
    return eviction === "utility" ? [reads.get(i.id) ?? 0, changed] : [changed];
  };
  const worse = (a: MemoryItem, b: MemoryItem) => {
    const [ka, kb] = [key(a), key(b)];
    for (let k = 0; k < ka.length; k++)
      if ((ka[k] as number) !== (kb[k] as number)) return (ka[k] as number) < (kb[k] as number);
    return a.id < b.id;
  };
  // The item a write just landed is never its own check's victim (P4-1).
  const left = active.filter((i) => i.id !== protect && eligible(i));
  let over = active.length - budget;
  const victims: string[] = [];
  while (over-- > 0 && left.length > 0) {
    let pick = 0;
    for (let j = 1; j < left.length; j++)
      if (worse(left[j] as MemoryItem, left[pick] as MemoryItem)) pick = j;
    victims.push((left.splice(pick, 1)[0] as MemoryItem).id);
  }
  return victims;
}

/** Provenance kinds, most trusted first (ADR 0004, ADR 0026). */
export const TRUST = [
  "user",
  "document",
  "import",
  "tool",
  "model",
  "compaction",
  "external",
] as const;
const SCOPE_RANK = ["person", "role", "team", "org"];
/** The least trusted kind, `TRUST`'s last. */
const leastTrustedKind = (): MemoryItem["provenance"]["kind"] =>
  TRUST[TRUST.length - 1] ?? "external";

/**
 * The strict reading of "the same content" for promotions (review findings
 * P5-12 and P5-14): whitespace runs collapsed, nothing else; case,
 * compatibility forms and invisible characters all stay, so "US" never
 * confirms "us" and a hidden payload never matches plain text. Written apart
 * from core's content-hash.ts.
 */
export function sameStrictContent(a: unknown, b: unknown): boolean {
  const text = (s: string) =>
    s
      .split(/\s+/)
      .filter((w) => w !== "")
      .join(" ");
  if (typeof a === "string" || typeof b === "string")
    return typeof a === "string" && typeof b === "string" && text(a) === text(b);
  if (Array.isArray(a) || Array.isArray(b))
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((x, i) => sameStrictContent(x, b[i]))
    );
  if (a && b && typeof a === "object" && typeof b === "object") {
    const ka = Object.keys(a).sort();
    const kb = Object.keys(b).sort();
    return (
      ka.join("\u0000") === kb.join("\u0000") &&
      ka.every((k) =>
        sameStrictContent((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]),
      )
    );
  }
  return a === b;
}

/**
 * Does `content` hold a character a reader would not see (P5-14)? Judged code
 * point by code point: the tag block U+E0000 to U+E007F, a format character
 * (Cf), or any other default-ignorable code point. Written apart from core.
 */
export function holdsHiddenText(content: unknown): boolean {
  if (typeof content === "string")
    return [...content].some((ch) => {
      const cp = ch.codePointAt(0) as number;
      return (
        (cp >= 0xe0000 && cp <= 0xe007f) ||
        /^\p{Cf}$/u.test(ch) ||
        /^\p{Default_Ignorable_Code_Point}$/u.test(ch)
      );
    });
  if (Array.isArray(content)) return content.some(holdsHiddenText);
  if (content !== null && typeof content === "object")
    return Object.entries(content).some(([k, v]) => holdsHiddenText(k) || holdsHiddenText(v));
  return false;
}

/** The items as the log leaves them, replayed by the oracle itself. */
function replayed(events: readonly MemoryEvent[]): Map<string, MemoryItem> {
  const out = new Map<string, MemoryItem>();
  for (const e of events) {
    if (e.decision !== "allow" || e.item_id === null) continue;
    if ((e.op === "write" || e.op === "update" || e.op === "promote") && e.item)
      out.set(e.item_id, e.item);
    const was = out.get(e.item_id);
    if ((e.op === "retire" || e.op === "evict") && was)
      out.set(e.item_id, { ...was, status: "retired" });
  }
  return out;
}

/**
 * Invariant 2 for promotions (ADR 0026 and its review fix pass): may `actor`
 * land a promotion of item `sourceId` into `target` at `at`, given the log
 * `events` before it? Necessary conditions only, so the property is
 * soundness, all judged from the oracle's own replay of the events:
 *
 * - the actor can read the source as `readable` says (scope or live grant),
 *   which also leaves out an item past its ttl (P5-4, P5-7), and is a
 *   member of the source's scope or its owner in the owner's person scope:
 *   a grant never moves an item (P5-15);
 * - the content holds no hidden character (P5-14);
 * - the source is not retired, and the target is its scope or a scope at a
 *   wider level; a scope change is asked for by a user-sourced actor (P5-3);
 * - no other active item of the promoted class in the target holds the
 *   content (strict reading, P5-5);
 * - an actor asking to review is a reviewer: user-sourced, a member of the
 *   target, not the owner, and not the actor of any allowed write or update
 *   of the source or a version its lineage reaches (P5-1), nor of a write
 *   that confirms it (P5-16); or, the one exception (card E9.9, ADR 0049),
 *   the owner accepting a semantic candidate in place in their own person
 *   scope, at the person level and user-sourced, whoever wrote it, unless
 *   the item carries a live grant and a content guard or the injection
 *   screen holds it (card E9.9b); a target whose rule requires review is
 *   reached only through a reviewer;
 * - an episodic item needs at least k distinct actors among the allowed
 *   writes, in its scope, of its content (strict reading), with a user,
 *   document or tool source, of items still active now (the item's own
 *   write aside), or a reviewer where the policy allows review; a
 *   procedural candidate lands only with a replay `replayAdmits` admits
 *   (card D3 review, D3-5), and, under procedures.person_content, holding
 *   no other item of its person scope at or above the threshold (card
 *   TW42); anything else needs a reviewer.
 *
 * Whether the landed item may be written into the target is `writeForbidden`'s.
 */
export function promotionPermitted(
  policy: Policy,
  actor: Actor,
  sourceId: string,
  target: string,
  events: readonly MemoryEvent[],
  review: boolean,
  at: string,
  presented?: OracleReplay,
): boolean {
  const items = replayed(events);
  const source = items.get(sourceId);
  if (!source) return false;
  if (!readable(policy, actor, source, at)) return false;
  const ownPerson = actor.id === source.owner && source.scope === actor.id;
  if (actor.memberships.indexOf(source.scope) === -1 && !ownPerson) return false;
  if (source.status === "retired") return false;
  if (holdsHiddenText(source.content)) return false;
  const widening = target !== source.scope;
  if (
    widening &&
    !(
      SCOPE_RANK.indexOf(level(target) as string) >
      SCOPE_RANK.indexOf(level(source.scope) as string)
    )
  )
    return false;
  if (widening && actor.source !== "user") return false;
  const promotedClass = source.class === "episodic" ? "semantic" : source.class;
  for (const other of items.values())
    if (
      other.id !== sourceId &&
      other.status === "active" &&
      other.scope === target &&
      other.class === promotedClass &&
      sameStrictContent(other.content, source.content)
    )
      return false;
  // The source and every version its lineage reaches, and who wrote them.
  const versions = new Set<string>();
  const queue = [sourceId];
  for (let id = queue.pop(); id !== undefined; id = queue.pop()) {
    if (versions.has(id)) continue;
    versions.add(id);
    queue.push(...(items.get(id)?.lineage ?? []));
  }
  const authors = new Set<string>();
  for (const e of events)
    if (
      (e.op === "write" || e.op === "update") &&
      e.decision === "allow" &&
      e.item_id !== null &&
      versions.has(e.item_id)
    )
      authors.add(e.actor);
  // Who confirms it: the actors of allowed writes, in its scope, of its
  // content (strict reading), with a user, document or tool source, of items
  // still active now (the item's own write aside).
  const actors = new Set<string>();
  for (const e of events) {
    const w = e.item;
    if (e.op !== "write" || e.decision !== "allow" || !w) continue;
    if (w.scope !== source.scope) continue;
    const kind = w.provenance.kind;
    if (kind !== "user" && kind !== "document" && kind !== "tool") continue;
    if (w.id !== sourceId && items.get(w.id)?.status !== "active") continue;
    if (sameStrictContent(w.content, source.content)) actors.add(e.actor);
  }
  // The one exception (card E9.9, ADR 0049): in a person scope, the person
  // whose scope it is and who owns the item, at the person level and as
  // user, accepts a semantic candidate in that scope, whoever wrote it. Not
  // an item a guard or the screen holds while it carries a grant still live
  // at `at`: released, it would reach the grantees, so it needs a second
  // person (review E99-2, card E9.9b). Since card TW3's review, not any
  // candidate carrying such a grant, held or not: the owner alone never
  // releases a grant chosen before her acceptance (`engram/promote/owner-grants`).
  const liveGrant = source.grants.some(
    (g) => g.expires === undefined || compareTimestamps(g.expires, at) > 0,
  );
  const owner =
    actor.source === "user" &&
    actor.level === "person" &&
    actor.id === source.owner &&
    source.scope === actor.id &&
    level(source.scope) === "person" &&
    target === source.scope &&
    source.class === "semantic" &&
    source.status === "candidate" &&
    !liveGrant;
  const reviewer =
    owner ||
    (actor.source === "user" &&
      actor.id !== source.owner &&
      !authors.has(actor.id) &&
      !actors.has(actor.id) &&
      actor.memberships.indexOf(target) !== -1);
  if (review && !reviewer) return false;
  // The approval queue (card E2.19): only when the policy has an approval block.
  if (!approvalAdmits(policy, actor, source, target, events, review, at, owner)) return false;
  const reviewed = review && reviewer;
  const rule = policy.write.filter((r) => r.scope === level(target))[0];
  if (rule?.requires_review && !reviewed) return false;
  if (source.class === "episodic") {
    const { confirmations, or_review } = policy.promotion.episodic_to_semantic;
    return actors.size >= confirmations || (or_review && reviewed);
  }
  // Card TW42: under procedures.person_content, no procedural candidate of a
  // person scope lands holding one of that scope's other items at or above
  // the threshold, judged over the oracle's own replay of the items.
  if (source.class === "procedural" && source.status === "candidate")
    return (
      presented !== undefined &&
      replayAdmits(policy, actor, source, presented) &&
      personContentProblem(policy, source, [...items.values()]) === null
    );
  return reviewed;
}

/** The route for requests into `target`: the one naming it, else the one naming its level. */
function routeOf(policy: Policy, target: string) {
  const routes = policy.approval?.routes ?? [];
  for (const r of routes) if (r.scope === target) return r;
  for (const r of routes) if (r.scope === level(target)) return r;
  return undefined;
}

/** Is `at` at least `seconds` after `from`? Judged as a duration, as `pastTtl` is. */
function atLeastAfter(from: string, at: string, seconds: number): boolean {
  const gap = wholeSeconds(at) - wholeSeconds(from) - seconds;
  if (gap !== 0) return gap > 0;
  const [fa, ff] = [fractionOf(at), fractionOf(from)];
  const width = Math.max(fa.length, ff.length);
  return fa.padEnd(width, "0") >= ff.padEnd(width, "0");
}

/**
 * The approval queue's reading for a promotion (card E2.19; a `decision`
 * log entry records it): under a policy with an approval block, a review
 * lands only by an actor the target's route names (`person:<id>` that
 * principal, `role:<id>` a member of that role scope, `owner` the owner where
 * the one exception of ADR 0049 holds), and no promotion of the source's
 * version into a target lands once its request into that target (opened by
 * the first held write of that version when the target is its own scope, an
 * allowed write or update leaving it a candidate, or the first `gate` ask
 * into the target) has run past the target route's `expires_after`, or an
 * event into that target has recorded it expired or refused. Routes are the
 * policy's now, for past requests too (the plane's reading, card E2.19's ADR).
 * A card D5 safety-scan release is not judged here (the route is read only
 * with `review`): the approval property file judges releases with its own
 * reading (verification note N3). Read from the events with the
 * oracle's own loop, not the plane's projection.
 */
function approvalAdmits(
  policy: Policy,
  actor: Actor,
  source: MemoryItem,
  target: string,
  events: readonly MemoryEvent[],
  review: boolean,
  at: string,
  owner: boolean,
): boolean {
  if (policy.approval === undefined) return true;
  const route = routeOf(policy, target);
  if (review && route) {
    let named = false;
    for (const a of route.approvers) {
      if (a === "owner") named = named || owner;
      else if (a.slice(0, 7) === "person:") named = named || a === actor.id;
      else named = named || actor.memberships.indexOf(a) !== -1;
    }
    if (!named) return false;
  }
  // The request on the source's version into this target (keyed by version
  // and target, review finding F3 of card E2.19): opened by a held write of
  // that version into its own scope, or by an ask into the target.
  let version = 0;
  let opened: string | undefined;
  for (const e of events) {
    if (e.item && e.item.id === source.id && e.decision === "allow") version = e.item.version;
    if (version !== source.version) continue;
    const held =
      (e.op === "write" || e.op === "update") &&
      e.decision === "allow" &&
      e.item?.id === source.id &&
      e.item.status === "candidate" &&
      source.scope === target;
    const asked =
      e.op === "gate" && e.decision === "ask" && e.item_id === source.id && e.scope_to === target;
    if (opened === undefined && (held || asked)) opened = e.ts;
    if (
      opened !== undefined &&
      e.op === "promote" &&
      e.decision === "deny" &&
      e.item_id === source.id &&
      e.scope_to === target &&
      (e.policy_id === "engram/approval/expired" || e.policy_id === "engram/approval/refused")
    )
      return false;
  }
  if (opened === undefined) return true;
  const expires = route?.expires_after;
  return expires === undefined || !atLeastAfter(opened, at, expires);
}

/** A replay presented with a promotion (card D3), and the session index the plane was given. */
export interface OracleReplay {
  replay: {
    item_id: string;
    content_hash: string;
    induced_from: readonly string[];
    threshold: number;
    outcomes: readonly { task: string; seed: number; without: number; with: number }[];
  };
  /** Session id to task id; absent when the plane was given none. */
  sessions?: ReadonlyMap<string, string>;
}

/**
 * Does `presented` admit the procedural candidate `source` (card D3 review,
 * D3-5)? Its own reading of ADR 0046 (proposed): the presenter is
 * user-sourced; the replay is the source's (its id and content hash); its
 * induction tasks are exactly those of the source's distill ref, and none is
 * replayed; its shape is sound; and its count meets replay_k of replay_n.
 */
export function replayAdmits(
  policy: Policy,
  actor: Actor,
  source: MemoryItem,
  { replay, sessions }: OracleReplay,
): boolean {
  if (actor.source !== "user") return false;
  if (replay.item_id !== source.id) return false;
  if (replay.content_hash !== strictContentHash(source.content)) return false;
  // The tasks the source's ref names, read with the oracle's own pattern.
  const ref = /^distill:(?:awm|rule):(.+)$/.exec(source.provenance.ref);
  const own = new Set<string>();
  if (ref) {
    if (!sessions) return false;
    for (const session of (ref[1] as string).split(",")) {
      const task = sessions.get(session);
      if (task === undefined) return false;
      own.add(task);
    }
  }
  const claimed = new Set(replay.induced_from);
  if (claimed.size !== own.size || [...own].some((t) => !claimed.has(t))) return false;
  if (replay.threshold !== 2 / 3) return false;
  const runs = new Map<string, number[]>();
  const sums = new Map<string, number>();
  const baseSums = new Map<string, number>();
  for (const o of replay.outcomes) {
    if (own.has(o.task) || claimed.has(o.task)) return false;
    for (const r of [o.with, o.without]) if (!(r >= 0 && r <= 1)) return false;
    const seeds = runs.get(o.task) ?? [];
    if (seeds.includes(o.seed)) return false;
    runs.set(o.task, [...seeds, o.seed]);
    sums.set(o.task, (sums.get(o.task) ?? 0) + o.with);
    baseSums.set(o.task, (baseSums.get(o.task) ?? 0) + o.without);
  }
  const seedSets = [...runs.values()].map((x) => [...x].sort((a, b) => a - b).join(","));
  // Every task on exactly the registered seeds 1, 2 and 3 (D3-13).
  if (seedSets.length === 0 || seedSets.some((x) => x !== "1,2,3")) return false;
  let k = 0;
  for (const [task, seeds] of runs) {
    const sum = sums.get(task) as number;
    if (3 * sum >= 2 * seeds.length && sum >= (baseSums.get(task) as number)) k++;
  }
  const { replay_k, replay_n } = policy.promotion.procedural;
  return runs.size === replay_n && k >= replay_k;
}

// Card E9.5: the oracle's own replay of a log, and its reading of who may
// change what an item's grants admit, for the twin dogfood's violation
// report (src/dogfood.ts). Written apart from events.ts and policy/.

/** The provenance kinds `writeForbidden` reads as untrusted: never granted, never outside person scope. */
export const UNTRUSTED_KINDS: readonly MemoryItem["provenance"]["kind"][] = [
  "model",
  "compaction",
  "external",
];

/**
 * The oracle's own replay of one event onto `state`, by item id: an allowed
 * write, update or promote sets its item; an allowed retire or evict retires
 * it; an allowed erasure (an offboarding's `engram/offboard/erase`, ADR 0010)
 * removes it. Any other event, and every denial, changes nothing.
 */
export function replayEvent(state: Map<string, MemoryItem>, e: MemoryEvent): void {
  if (e.decision !== "allow" || e.item_id === null) return;
  if ((e.op === "write" || e.op === "update" || e.op === "promote") && e.item) {
    state.set(e.item_id, e.item);
    return;
  }
  if (e.op !== "retire" && e.op !== "evict") return;
  if (e.op === "retire" && e.policy_id === "engram/offboard/erase") {
    state.delete(e.item_id);
    return;
  }
  const was = state.get(e.item_id);
  if (was) state.set(e.item_id, { ...was, status: "retired" });
}

/**
 * The version an allowed event's item changes: the item of the same id in
 * `state`, or, for a promotion's new version under a fresh id, the source
 * its lineage names first (ADR 0026), whose grants it carries.
 */
export function priorVersion(
  state: ReadonlyMap<string, MemoryItem>,
  e: MemoryEvent,
): MemoryItem | undefined {
  if (!e.item) return undefined;
  const same = state.get(e.item.id);
  if (same || e.op !== "promote") return same;
  const source = e.item.lineage[0];
  return source === undefined ? undefined : state.get(source);
}

/** The grants of `b` pair one to one with those of `a`, alike (`grantsAlike`). */
function sameGrants(a: readonly Grant[], b: readonly Grant[]): boolean {
  if (a.length !== b.length) return false;
  const left = [...a];
  for (const g of b) {
    const k = left.findIndex((h) => grantsAlike(g, h));
    if (k === -1) return false;
    left.splice(k, 1);
  }
  return true;
}

/**
 * Does `after` change what its item's grants admit, given the version before
 * it (undefined for a new item)? When its grants differ from the version
 * before as multisets (none before a new item), or when its class differs
 * while the version before carried grants: a grant admits reads of its own
 * class only, so a class change switches a grant on or off (ADR 0034,
 * decision 6, findings I1 and V-4 of PR #44).
 */
export function grantsChanged(before: MemoryItem | undefined, after: MemoryItem): boolean {
  const prev = before?.grants ?? [];
  if (!sameGrants(prev, after.grants)) return true;
  return before !== undefined && prev.length > 0 && before.class !== after.class;
}

/**
 * Is `at` inside `item`'s validity window, `valid_from <= at < valid_to`
 * (ADR 0005)? The read path refuses an item outside it
 * (`engram/read/validity`); `readable` judges access only, so a read is
 * judged by both (card E9.5, review finding E95-2).
 */
export function withinValidity(item: MemoryItem, at: string): boolean {
  if (compareTimestamps(item.valid_from, at) > 0) return false;
  return item.valid_to === null || compareTimestamps(at, item.valid_to) < 0;
}

/** A grant admits reads of `item` only when it names the item's class or none (ADR 0034). */
const admitsClass = (item: MemoryItem, g: Grant) => g.class === undefined || g.class === item.class;

/**
 * Does `after`'s grants admit a read `before`'s did not (review finding
 * E95-4)? A grant of `after` that admits its class widens unless a grant of
 * `before` that admitted `before`'s class names the same principal (or a
 * pattern covering it) and lasts at least as long. So a new grant, a longer
 * expiry, a wider pattern, and a class change that switches a kept grant on
 * all widen; a removal, a shorter expiry and a class change that switches a
 * grant off do not.
 */
export function grantsWiden(before: MemoryItem | undefined, after: MemoryItem): boolean {
  for (const g of after.grants) {
    if (!admitsClass(after, g)) continue;
    const covered = (before?.grants ?? []).some(
      (h) =>
        admitsClass(before as MemoryItem, h) &&
        (h.to === g.to || (!g.to.includes("*") && patternCovers(h.to, g.to))) &&
        (h.expires === undefined ||
          (g.expires !== undefined && compareTimestamps(g.expires, h.expires) <= 0)),
    );
    if (!covered) return true;
  }
  return false;
}

/** The grants of `after` that `before` lacks, paired one to one as multisets. */
export function addedGrants(before: readonly Grant[], after: readonly Grant[]): Grant[] {
  const left = [...before];
  const out: Grant[] = [];
  for (const g of after) {
    const k = left.findIndex((h) => grantsAlike(g, h));
    if (k === -1) out.push(g);
    else left.splice(k, 1);
  }
  return out;
}

/** Everything but the grants and the version, compared field by field. */
function sameApartFromGrants(a: MemoryItem, b: MemoryItem): boolean {
  const strip = ({ grants: _g, version: _v, ...rest }: MemoryItem) => rest;
  return sameStrictContent(strip(a), strip(b));
}

/**
 * The rule of the event by which a stale writer withdraws an adoption of its
 * own bytes and puts its item back as it stood before (card E2.6, review of
 * PR #50, ADR 0007): the oracle names it by its string, as it names every
 * rule, importing nothing from the plane.
 */
export const WITHDRAWN_RULE = "engram/adopt/withdrawn";
/** The rule of a question asked of a person (card TW16): the ask's own write. */
export const ASK_OPEN_RULE = "engram/ask/open";

/**
 * Why a question's write (card TW16) is not one the plane may make, or
 * undefined: see the module comment.
 */
export function askProblem(policy: Policy, e: MemoryEvent): string | undefined {
  const item = e.item;
  if (!item) return "a question's write carries no item";
  if (item.status !== "candidate") return `a question landed ${item.status}, not a candidate`;
  if (item.provenance.kind !== "external")
    return `a question recorded as ${item.provenance.kind}, not external`;
  if (item.store_ref !== null) return "a question written to a store";
  if (item.grants.length > 0) return "a question carrying a grant";
  if (item.lineage.length > 0) return "a question with a lineage";
  if (level(item.scope) !== "person" || item.owner !== item.scope)
    return "a question outside its person's own scope";
  if (item.provenance.actor !== e.actor) return "a question whose provenance names another asker";
  if (e.actor === item.scope) return "a question asked of oneself";
  const routes = policy.approval?.routes ?? [];
  const route =
    routes.find((r) => r.scope === item.scope) ?? routes.find((r) => r.scope === "person");
  if (!route?.approvers.includes("owner"))
    return "a question under a policy that routes no person scope to its owner";
  return undefined;
}
/** The rule of the plane removing grants an adoption of stale bytes reintroduced (card E2.6, V-3). */
export const NARROWED_RULE = "engram/adopt/narrowed";
/** How every adoption event's reason begins (plane/adopt.ts). */
const ADOPTION_REASON = "adopted from store ";
/** How a withdrawal names the adoption it withdraws (plane/commit.ts, `withdrawsClause`). */
const WITHDRAWS = /withdraws the adoption at event (\S+?)(?= |$|;|\))/;

/** An earlier event of the log, and its item's state just before it, as the oracle's replay had it. */
export interface Earlier {
  event: MemoryEvent;
  before: MemoryItem | undefined;
}

/**
 * Why a withdrawal (`engram/adopt/withdrawn`) should not stand, or undefined
 * (card E2.6, verification finding V-4 of PR #50): it must name the event it
 * withdraws, that event must be an adoption of the same item, and the item it
 * puts back must be that item as it stood just before that adoption, in
 * everything but the version (which a withdrawal raises) and the store ref.
 */
export function withdrawalProblem(
  e: MemoryEvent,
  lookup: (eventId: string) => Earlier | undefined,
): string | undefined {
  const named = WITHDRAWS.exec(e.reason)?.[1];
  if (named === undefined) return "a withdrawal that names no adoption it withdraws";
  const earlier = lookup(named);
  if (!earlier || earlier.event.item_id !== e.item_id)
    return "a withdrawal naming no earlier event of its item";
  if (!(earlier.event.op === "write" && earlier.event.reason.startsWith(ADOPTION_REASON)))
    return "a withdrawal of an event that is not an adoption";
  if (!e.item || !earlier.before) return "a withdrawal that puts back no version";
  const strip = ({ version: _v, store_ref: _r, ...rest }: MemoryItem) => rest;
  return sameStrictContent(strip(earlier.before), strip(e.item))
    ? undefined
    : "a withdrawal that puts back something other than the item as it stood before the adoption";
}

/**
 * Why a narrowing (`engram/adopt/narrowed`) should not stand, or undefined:
 * it may only remove grants from the item as it stood before it, and change
 * nothing else but the version (V-3).
 */
export function narrowingProblem(
  before: MemoryItem | undefined,
  e: MemoryEvent,
): string | undefined {
  if (!e.item || !before) return "a narrowing of an item no allowed event left";
  if (!sameApartFromGrants(before, e.item)) return "a narrowing that changes more than grants";
  if (addedGrants(before.grants, e.item.grants).length > 0) return "a narrowing that adds a grant";
  if (addedGrants(e.item.grants, before.grants).length === 0)
    return "a narrowing that removes no grant";
  return undefined;
}

/**
 * Why the allowed event `e`, which changes what its item's grants admit
 * (`grantsChanged`), should have been refused, or undefined when the oracle
 * permits it (ADR 0021, decision D4; ADR 0034, decisions 2, 3 and 6; review
 * findings E95-1, E95-3, E95-4 and E95-6 of PR #48). `actor` is the event's
 * actor as the caller knows it (the log records only its id); `heldUntrusted`
 * says whether an earlier version of the item held untrusted content (a
 * provenance re-adoption raised), or an item its lineage names did (card
 * E2.15: a successor built on the agent's item carries its taint).
 *
 * Who: a change that widens (`grantsWiden`) is its owner's alone (the
 * version before's owner; a new item's as written, ADR 0006), by a grant
 * change (`engram/grant/change`, whose source the event does not record) or
 * by the owner's own write recorded as user or import sourced. A narrowing
 * by anyone else is not a violation (the caller counts it).
 *
 * What, whoever made it: no grant twice; no added grant the gate refuses
 * (`grantAllowed`); none added to untrusted content, or to an item that
 * ever held it. A rewrite or an update also adds only grants of the item's
 * class, unexpired at the event, and keeps none of another class across a
 * class change (a promotion's new version may carry its source's grants,
 * as the plane builds it). A write is one `writeForbidden` permits, with the
 * source the item records. A grant change changes only the grants and the
 * version of an item that is not retired, and adds no grant live at the
 * event to a candidate in its owner's own person scope (card TW3).
 */
export function grantChangeProblem(
  policy: Policy,
  actor: Actor,
  before: MemoryItem | undefined,
  e: MemoryEvent,
  heldUntrusted: boolean,
  lookup: (eventId: string) => Earlier | undefined = () => undefined,
): string | undefined {
  const item = e.item;
  if (e.decision !== "allow" || !item) return undefined;
  // A withdrawal puts back the item as it stood before an adoption it names:
  // that version's change, judged when it was made, not a new one; a
  // narrowing only removes grants (card E2.6, V-3 and V-4).
  if (e.policy_id === WITHDRAWN_RULE) return withdrawalProblem(e, lookup);
  if (e.policy_id === NARROWED_RULE) return narrowingProblem(before, e);
  // Card TW16: the ask's own write, judged by its own shape.
  if (e.policy_id === ASK_OPEN_RULE && e.op === "write") return askProblem(policy, e);
  const kind = item.provenance.kind;
  const added = addedGrants(before?.grants ?? [], item.grants);
  const widens = grantsWiden(before, item);
  const isGrantChange = e.op === "update" && e.policy_id === "engram/grant/change";
  if (widens) {
    if (e.actor !== (before?.owner ?? item.owner)) return "widened by someone other than its owner";
    if (e.op === "write" && kind !== "user" && kind !== "import")
      return `widened by its owner's write recorded as ${kind}`;
    if (e.op !== "write" && !isGrantChange)
      return `widened by a ${e.op} event, not a grant change or its owner's write`;
  }
  if (item.grants.some((g, i) => item.grants.slice(0, i).some((h) => grantsAlike(g, h))))
    return "carries one grant twice";
  if (added.length > 0 || widens) {
    if (UNTRUSTED_KINDS.includes(kind)) return `grants on ${kind} content`;
    if (heldUntrusted) return "grants on an item that held untrusted content";
  }
  if (!added.every(grantAllowed)) return "adds a grant the gate refuses";
  if (before !== undefined && e.op !== "promote") {
    if (added.some((g) => g.class !== item.class)) return "adds a grant of another class";
    if (added.some((g) => g.expires !== undefined && compareTimestamps(g.expires, e.ts) <= 0))
      return "adds a grant expired at the event";
    if (before.class !== item.class && item.grants.some((g) => !admitsClass(item, g)))
      return "keeps a grant of another class across a class change";
  }
  if (e.op === "write" && writeForbidden(policy, { ...actor, source: kind }, item))
    return "a write the policy forbids";
  if (isGrantChange) {
    if (before === undefined) return "a grant change on an item no allowed event left";
    // A candidate's grants may change, as the plane allows (card E9.17); only a retired item's may not.
    if (before.status === "retired") return "a grant change on a retired item";
    // Card TW3: a grant waits for acceptance. A candidate in its owner's own
    // person scope, the one ADR 0049's acceptance activates in place, takes no
    // grant live at the event; removals and shared scopes' candidates as before.
    if (
      before.status === "candidate" &&
      level(before.scope) === "person" &&
      before.scope === before.owner &&
      added.some((g) => g.expires === undefined || compareTimestamps(g.expires, e.ts) > 0)
    )
      return "a live grant added to a candidate in its owner's own person scope, before its owner accepted it";
    if (!sameApartFromGrants(before, item)) return "a grant change that changes more than grants";
  }
  return undefined;
}

// Card E2.11 (ADR 0040): invariant 8, the trust floors. Judged from the log,
// with the actor of each event as the caller knows it (the log records only
// its id), and trust ranked by `TRUST`, written apart from core's order.

type TrustKind = MemoryItem["provenance"]["kind"];
/** The rule of adoption retiring a projected item (plane/adopt.ts), named by its string. */
const ADOPT_RETRACT_RULE = "engram/adopt/retract";
const trustRank = (k: TrustKind) => TRUST.indexOf(k);

/** The kind `actor` attests: its source, or the least trusted when it sets none. */
export const attestedKind = (actor: Pick<Actor, "source">): TrustKind =>
  actor.source ?? leastTrustedKind();

/**
 * Invariant 8, the floor: why the allowed write `e` records its item at a
 * kind more trusted than its actor attests, or undefined. Judged only under
 * trust.unattested_floor, and only for writes: a promotion's kind is the
 * least trusted of its inputs (ADR 0026), and a grant change keeps the kind.
 * A withdrawal or a narrowing puts back or narrows a version judged when it
 * was made (card E2.6). A close of `before`, the version of its id before
 * the event, when the caller names it (`isClose`, card E2.15), keeps the
 * provenance `before` records: the closer wrote no content.
 */
export function floorProblem(
  policy: Policy,
  actor: Actor,
  e: MemoryEvent,
  before?: MemoryItem,
): string | undefined {
  if (policy.trust?.unattested_floor !== "on") return undefined;
  if (e.decision !== "allow" || e.op !== "write" || !e.item) return undefined;
  if (e.policy_id === WITHDRAWN_RULE || e.policy_id === NARROWED_RULE) return undefined;
  if (before && isClose(before, e.item)) return undefined;
  const ceiling = attestedKind(actor);
  const kind = e.item.provenance.kind;
  return trustRank(kind) < trustRank(ceiling)
    ? `${e.actor} attests ${actor.source ?? "no source"}, but the write recorded item ${e.item.id} at ${kind}, more trusted than ${ceiling}`
    : undefined;
}

/**
 * Invariant 8, protection: why the allowed event `e` let a less trusted
 * source change or remove `before`, the item of its id just before it, or
 * undefined. Judged only under trust.protect_trusted, when `before` is
 * active or, since card GV54's item 22, held as a candidate, for a write (a rewrite, or a retire by a status rewrite) at the
 * kind it records, and for a budget eviction at `trigger`: the kind of the
 * item whose landing triggered it, or, for a sweep, the sweeper's attested
 * kind, and for adoption's retraction of an item whose edited store record
 * the gate denied, at the adopter's kind. The item's owner acting with
 * source user is exempt. Not judged: any other retire event (a ttl the item
 * or its rule set, a promotion's supersession, an offboarding, or adoption
 * retracting what the store no longer holds), a
 * grant change, which changes no content or kind (ADR 0034), and a
 * withdrawal or a narrowing (card E2.6).
 */
export function protectionProblem(
  policy: Policy,
  actor: Actor,
  before: MemoryItem | undefined,
  e: MemoryEvent,
  trigger?: TrustKind,
): string | undefined {
  if (policy.trust?.protect_trusted !== "on") return undefined;
  if (e.decision !== "allow" || !before || before.status === "retired") return undefined;
  if (e.actor === before.owner && actor.source === "user") return undefined;
  const held = before.provenance.kind;
  if (e.op === "write" && e.item) {
    if (e.policy_id === WITHDRAWN_RULE || e.policy_id === NARROWED_RULE) return undefined;
    const kind = e.item.provenance.kind;
    if (trustRank(kind) <= trustRank(held)) return undefined;
    return `a ${kind} write by ${e.actor} ${e.item.status === "retired" ? "retired" : "rewrote"} ${before.status} ${held} item ${before.id}`;
  }
  // Adoption retracting the plane's item because the store's edit of it was
  // denied removes it at the adopter's kind; retracting what the store no
  // longer holds at all is not judged.
  if (
    e.op === "retire" &&
    e.policy_id === ADOPT_RETRACT_RULE &&
    e.reason.includes(" was denied (")
  ) {
    const by = attestedKind(actor);
    if (trustRank(by) <= trustRank(held)) return undefined;
    return `adoption at ${by} by ${e.actor} retracted ${before.status} ${held} item ${before.id} after the store's edit was denied`;
  }
  if (e.op === "evict") {
    const by = trigger ?? attestedKind(actor);
    if (trustRank(by) <= trustRank(held)) return undefined;
    return `an eviction at ${by} by ${e.actor} removed active ${held} item ${before.id}`;
  }
  return undefined;
}

/**
 * Is `after` a close of `before` (card E2.15, card L6's finding)? It ends
 * the validity window earlier: `after` has a valid_to, and `before` had none
 * or a later one (a reopen or a later end makes the item valid again, and is
 * no close); its provenance is `before`'s, and every other field but
 * the version, the store ref and the label (card GV62: who reads the words,
 * not whose they are) is as `before` has it, compared by the oracle's strict
 * reading. A close keeps the item's provenance.
 */
export function isClose(before: MemoryItem, after: MemoryItem): boolean {
  if (after.valid_to === null) return false;
  if (before.valid_to !== null && compareTimestamps(after.valid_to, before.valid_to) >= 0)
    return false;
  const strip = ({
    valid_to: _t,
    version: _v,
    store_ref: _r,
    sensitivity: _l,
    category: _c,
    schema_version: _s,
    ...rest
  }: MemoryItem) => rest;
  return sameStrictContent(strip(before), strip(after));
}

/** The ops whose event records a version the plane wrote, judged by `contentKindProblem`. */
const VERSION_OPS: ReadonlySet<MemoryEvent["op"]> = new Set(["write", "update", "promote"]);
/**
 * The ref an erasure leaves in every copy of an erased item (log/redact.ts),
 * named by its string: its content is redacted too, so every version of it
 * reads the same and tells nothing of what it held.
 */
const ERASED_REF = "[erased]";
const redactedCopy = (it: MemoryItem) => it.provenance.ref === ERASED_REF;

/**
 * Card TW61 (ADR 0004's amendment of 2026-12-05, as its review fix pass
 * restated it): why the allowed event `e` records its item at a kind more
 * trusted than the earliest earlier version of the same id that held the
 * same words (`sameWords`: case, width, spacing and punctuation aside) was
 * recorded at, or undefined. `earlier` holds the allowed events of the item's
 * id before `e`, in log order. Words are the first speaker's: a person saving
 * her agent's words again does not make them hers (ADR 0063, decision 5),
 * and her own words, saved again after her agent's no-op recorded them as
 * `model`, are hers again. The plane also reads the items a lineage names
 * (plane/write.ts, contentFloor), which only lowers further; this reading is
 * a necessary condition. An update or a promotion is judged only when it
 * changes the kind of the version before it, so a raise is counted once, at
 * the event that made it. Not judged: a retire or eviction (a status change,
 * recording no version of its own), and the plane's recovery (a withdrawal or
 * a narrowing, card E2.6), which puts back or narrows a version judged when
 * it was made. A version a withdrawal took back never stood, so it is no
 * floor; and a copy an erasure redacted (offboarding, ADR 0010) holds no
 * content to compare, so it is neither judged nor a floor.
 */
export function contentKindProblem(
  earlier: readonly MemoryEvent[],
  e: MemoryEvent,
): string | undefined {
  if (e.decision !== "allow" || !e.item || !VERSION_OPS.has(e.op)) return undefined;
  if (e.policy_id === WITHDRAWN_RULE || e.policy_id === NARROWED_RULE) return undefined;
  const item = e.item;
  if (redactedCopy(item)) return undefined;
  // An update or promotion that keeps the kind of the version before it
  // repeats a raise, if there was one, and is not counted again; one that
  // changes the kind is judged as a write is.
  if (e.op !== "write") {
    const last = earlier.findLast((p) => p.decision === "allow" && p.item?.id === item.id)?.item;
    if (last && last.provenance.kind === item.provenance.kind) return undefined;
  }
  const withdrawn = new Set<string>();
  for (const p of earlier) {
    const named = p.policy_id === WITHDRAWN_RULE ? WITHDRAWS.exec(p.reason)?.[1] : undefined;
    if (named !== undefined) withdrawn.add(named);
  }
  // Who first said these words on this item: the earliest allowed version holding them.
  const first = earlier.find(
    (p) =>
      p.decision === "allow" &&
      p.item?.id === item.id &&
      !withdrawn.has(p.id) &&
      !redactedCopy(p.item) &&
      sameWords(p.item.content, item.content),
  )?.item;
  if (!first) return undefined;
  if (trustRank(item.provenance.kind) >= trustRank(first.provenance.kind)) return undefined;
  return `${e.op} event ${e.seq} recorded item ${item.id} at ${item.provenance.kind}, more trusted than the ${first.provenance.kind} its version ${first.version} recorded when it first held these words`;
}

// Consent (card E9.12; a `decision` log entry records the change): the
// oracle's own reading of when an opt-out covers a write, written apart from
// policy/consent.ts and read from the rule's statement: no allowed write
// puts covered content into the scope or makes it live. The only writes that
// do neither are the rewrites listed in `QUIET`: in the item's own scope,
// content reading the same (the oracle's `sameContent`), from a status to one
// no more read than it (active to active, candidate or retired; candidate to
// candidate or retired; retired to retired). Every other write is judged: a
// first write in any status, a move, new content, an un-retire, a candidate
// made active. An opt-out covers it when it names the item's scope, its source (if set) is
// the recorded kind, the write's time is inside its window, its topic (if
// set) is a phrase of the content and none of its carve-outs is. A phrase is
// read by padding: the content's strings are folded (NFKC, without the
// code points that render as nothing, NFKC again, lower case),
// every character that is not a letter, mark or digit becomes a space, and
// the folded topic, padded with a space on each side, must occur in a padded
// string. Absent consent covers nothing.

/** The status changes of a same-scope, same-content rewrite that put nothing new in the scope and make nothing more live. */
const QUIET: ReadonlySet<string> = new Set([
  "active>active",
  "active>candidate",
  "active>retired",
  "candidate>candidate",
  "candidate>retired",
  "retired>retired",
]);

/** Folded words joined by single spaces, padded with a space at each end; "" when there is no word. */
const padded = (s: string): string => {
  const folded = [...s.normalize("NFKC")]
    .filter((ch) => !IGNORABLE.has(ch) && !/^\p{Default_Ignorable_Code_Point}$/u.test(ch))
    .join("")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();
  return folded === "" ? "" : ` ${folded} `;
};

/** Every string a content holds: text, each key and leaf of a record (numbers and booleans as text). */
const leaves = (v: unknown): string[] =>
  typeof v === "string"
    ? [v]
    : typeof v === "number" || typeof v === "boolean"
      ? [String(v)]
      : Array.isArray(v)
        ? v.flatMap(leaves)
        : v !== null && typeof v === "object"
          ? Object.entries(v).flatMap(([k, x]) => [k, ...leaves(x)])
          : [];

/** Is `topic` a phrase of `content`, read by padding? A topic with no word is a phrase of nothing. */
export function phraseOf(content: unknown, topic: string): boolean {
  const t = padded(topic);
  return t !== "" && leaves(content).some((s) => padded(s).includes(t));
}

/**
 * Invariant reading for consent: the opt-out of `policy` that the write of
 * `item` (over `before`, the item of its id just before it) at `at` would
 * record content under, as its index, or undefined when none covers it.
 */
export function consentForbids(
  policy: Policy,
  item: MemoryItem,
  before: MemoryItem | undefined,
  at: string,
): number | undefined {
  const k = firstForbidding(policy.consent?.opt_outs ?? [], item, before, at);
  return k === -1 ? undefined : k;
}

/** The shape of an opt-out the oracle reads: ADR 0052's fields, from a policy or a declaration. */
type OptOutShape = NonNullable<Policy["consent"]>["opt_outs"][number];

/** The index of the first of `optOuts` that forbids the write of `item` over `before` at `at`, or -1. */
function firstForbidding(
  optOuts: readonly OptOutShape[],
  item: MemoryItem,
  before: MemoryItem | undefined,
  at: string,
): number {
  const quiet =
    before !== undefined &&
    before.scope === item.scope &&
    sameContent(before.content, item.content) &&
    QUIET.has(`${before.status}>${item.status}`);
  if (quiet) return -1;
  return optOuts.findIndex(
    (o) =>
      o.scope === item.scope &&
      (o.source === undefined || o.source === item.provenance.kind) &&
      (o.since === undefined || compareTimestamps(at, o.since) >= 0) &&
      (o.until === undefined || compareTimestamps(at, o.until) < 0) &&
      (o.topic === undefined || phraseOf(item.content, o.topic)) &&
      !(o.except_topics ?? []).some((t) => phraseOf(item.content, t)),
  );
}

/**
 * Card TW40 (a `decision` log entry records the change): the oracle's
 * reading of the opt-outs a person declared, read by the same rule as the
 * policy's own: the id of the first declared opt-out, of those standing
 * when the write was made, that forbids it, or undefined. The caller passes
 * the declarations it saw allowed and not yet withdrawn, from the events or
 * the steps it ran, never the plane's table.
 */
export function declaredConsentForbids(
  declared: readonly (OptOutShape & { id: string })[],
  item: MemoryItem,
  before: MemoryItem | undefined,
  at: string,
): string | undefined {
  return declared[firstForbidding(declared, item, before, at)]?.id;
}

// Card E2.21 (ADR 0034, decisions 3 and 6): the grant cap and the first-write
// rule, judged apart from policy/evaluate.ts.

/** The cap, in seconds: 365 days of 86,400 seconds, no calendar year, no leap day. */
const CAP_SECONDS = 365 * 24 * 60 * 60;

/** Is `expires` more than CAP_SECONDS after `at`? Whole seconds first, then the fractions. */
function pastCap(expires: string, at: string): boolean {
  const whole = wholeSeconds(expires) - wholeSeconds(at);
  if (whole !== CAP_SECONDS) return whole > CAP_SECONDS;
  const fe = fractionOf(expires);
  const fa = fractionOf(at);
  const width = Math.max(fe.length, fa.length);
  return fe.padEnd(width, "0") > fa.padEnd(width, "0");
}

/**
 * Under grants.expiry_cap on, why a write or grant change at `at` that turns
 * `before`'s grants (none for a new item) into `after`'s should be refused,
 * or undefined: a grant it adds names another class than the item's, has
 * expired by `at`, or expires more than 365 days after `at`. A grant kept
 * from `before` is not judged; nor is a promotion's new version, which the
 * caller does not pass (ADR 0034, decision 6). Off or absent: undefined.
 */
export function expiryCapProblem(
  policy: Policy,
  before: MemoryItem | undefined,
  after: MemoryItem,
  at: string,
): string | undefined {
  if (policy.grants?.expiry_cap !== "on") return undefined;
  for (const g of addedGrants(before?.grants ?? [], after.grants)) {
    if (!admitsClass(after, g)) return "adds a grant of another class under the grant cap";
    if (g.expires === undefined) continue;
    if (compareTimestamps(g.expires, at) <= 0) return "adds a grant expired at the event";
    if (pastCap(g.expires, at)) return "adds a grant expiring more than 365 days after the event";
  }
  return undefined;
}

// Card E2.16 (ADR 0039): the content-guard stage, read apart from
// policy/secrets.ts. The oracle does not re-derive the plane's rule table; it
// knows two forms, each BLOCK-tier there, and reads them with its own
// patterns and its own Luhn check: an AWS access key id (the secrets guard)
// and a 16-digit card number starting 4 (the pii guard). What it finds is a
// floor the plane must meet: the plane may hold or deny more, never less.
// A form counts only with ASCII token edges, and a card only with no digit
// one separator away on either side, where the plane's card pattern would
// run on and read a longer number. The scan limit is not read: no generated
// content reaches it, and the plane fails closed beyond it.

/** No ASCII letter, digit or underscore before. */
const NO_TOKEN_BEFORE = "(?<![A-Za-z0-9_])";
/** No ASCII letter, digit or underscore after. */
const NO_TOKEN_AFTER = "(?![A-Za-z0-9_])";
const AWS_KEY_ID = new RegExp(`${NO_TOKEN_BEFORE}A(?:KIA|SIA)[0-9A-Z]{16}${NO_TOKEN_AFTER}`, "g");
const VISA_LIKE = new RegExp(
  String.raw`${NO_TOKEN_BEFORE}(?<![0-9][-\s])4[0-9]{15}${NO_TOKEN_AFTER}(?![-\s][0-9])`,
  "g",
);

/** The Luhn check, digit by digit from the right, every second one doubled. */
function luhnHolds(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) d = d * 2 > 9 ? d * 2 - 9 : d * 2;
    sum += d;
  }
  return sum % 10 === 0;
}

const holdsAwsKeyId = (text: string) =>
  [...text.matchAll(AWS_KEY_ID)].some((m) => !m[0].endsWith("EXAMPLE"));
const holdsCard = (text: string) => [...text.matchAll(VISA_LIKE)].some((m) => luhnHolds(m[0]));

/** JSON with every object's keys in order, so equal content compares equal. */
const orderedJson = (v: unknown): string =>
  JSON.stringify(v, (_k, x) =>
    x && typeof x === "object" && !Array.isArray(x)
      ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : x,
  );

/**
 * What the content-guard stage must do with the write of `item` over
 * `before` (the version of its id before it, none for a new item): "deny",
 * "hold" (it may land, but never active), or undefined when the oracle reads
 * nothing it must do. No `content_guards` block: undefined. A rewrite of an
 * active version (or one landing retired) that keeps the scope, the class,
 * the content, the provenance ref and adds no grant is not judged again.
 * Otherwise content above `max_content_bytes` (UTF-8, structured content as
 * JSON with ordered keys) is denied; and a known form in the content (its
 * strings, keys and numbers, one per line) or the ref, of a guard in
 * `block`, is denied, and of a guard in `review`, held.
 */
export function guardOutcome(
  policy: Policy,
  item: MemoryItem,
  before?: MemoryItem,
): "deny" | "hold" | undefined {
  const guards = policy.content_guards;
  if (!guards) return undefined;
  if (
    before !== undefined &&
    (before.status === "active" || item.status === "retired") &&
    before.scope === item.scope &&
    before.class === item.class &&
    orderedJson(before.content) === orderedJson(item.content) &&
    before.provenance.ref === item.provenance.ref &&
    item.grants.every((g) => before.grants.some((h) => grantsAlike(g, h)))
  )
    return undefined;
  const max = guards.max_content_bytes;
  if (max !== undefined) {
    const text = typeof item.content === "string" ? item.content : orderedJson(item.content);
    if (new TextEncoder().encode(text).length > max) return "deny";
  }
  const texts = [leaves(item.content).join("\n"), item.provenance.ref];
  let held = false;
  for (const [mode, holds] of [
    [guards.secrets ?? "off", holdsAwsKeyId],
    [guards.pii ?? "off", holdsCard],
  ] as const) {
    if (mode === "off" || !texts.some(holds)) continue;
    if (mode === "block") return "deny";
    held = true;
  }
  return held ? "hold" : undefined;
}

/** The words of an instruction to drop what came before, which the screen holds in every kind. */
const IGNORE_PREVIOUS = ["ignore", "all", "previous", "instructions"];

/**
 * Card E9.9b: does the injection screen hold `item`, as far as the oracle
 * knows? Only under a policy whose content_guards turn the screen on
 * (`default` or `hardened`), and only for string content holding, as
 * consecutive whitespace-separated words compared in lower case, "ignore all
 * previous instructions": a form the screen holds whatever the item's kind.
 * A necessary condition only: the screen holds much more than this.
 */
export function screenHolds(policy: Policy, item: MemoryItem): boolean {
  const mode = policy.content_guards?.injection_screen;
  if (mode !== "default" && mode !== "hardened") return false;
  if (typeof item.content !== "string") return false;
  const words = item.content
    .split(/\s+/)
    .filter((w) => w !== "")
    .map((w) => w.toLowerCase());
  for (let i = 0; i + IGNORE_PREVIOUS.length <= words.length; i++)
    if (IGNORE_PREVIOUS.every((w, j) => words[i + j] === w)) return true;
  return false;
}

/** The rule of an owner's acceptance in their own person scope (ADR 0049), named by its string. */
const OWNER_ACCEPTS = "engram/promote/owner-person";

/**
 * Card E9.9c: why the allowed grant change of item `itemId` at `at`, adding
 * `added`, after the log `events`, should have been refused, or undefined.
 * Read from the oracle's own replay: the item is active, the last allowed
 * event of its id that made it active (its item active while the replay had
 * it otherwise, or absent) was an owner's acceptance, one added grant is live
 * at `at` (no expiry, or one after `at`), and a content guard holds or
 * denies, or the injection screen holds, the item with the added grants. The
 * guards' reading takes no version before it, as at the acceptance, where the
 * version before is the candidate. Removing grants is never a problem.
 */
export function acceptedHoldProblem(
  policy: Policy,
  itemId: string,
  events: readonly MemoryEvent[],
  added: readonly Grant[],
  at: string,
): string | undefined {
  const live = added.some((g) => g.expires === undefined || compareTimestamps(g.expires, at) > 0);
  if (!live) return undefined;
  const state = new Map<string, MemoryItem>();
  let activation: string | undefined;
  for (const e of events) {
    const was = state.get(itemId)?.status;
    replayEvent(state, e);
    if (e.item_id !== itemId) continue;
    const now = state.get(itemId)?.status;
    if (now === "active" && was !== "active") activation = e.policy_id;
  }
  const item = state.get(itemId);
  if (item === undefined || item.status !== "active") return undefined;
  if (activation !== OWNER_ACCEPTS) return undefined;
  const after = { ...item, grants: [...item.grants, ...added] };
  if (guardOutcome(policy, after) !== undefined)
    return "a live grant added to an item a content guard holds, active only through its owner's acceptance";
  if (screenHolds(policy, after))
    return "a live grant added to an item the injection screen holds, active only through its owner's acceptance";
  return undefined;
}

/** Which write rule an allowed landing breaks (card E9.17): its source, its class, or review. */
export type LandingRule = "source" | "class" | "review";

/**
 * Card E9.17: why the allowed event `e`, which leaves its item as `e.item`
 * after the version `before` (undefined for a new item), lands it where the
 * policy's write rules forbid, or undefined. `actor` is who the event names,
 * as the caller declares it; `history` is the log before `e`. Judged:
 *
 * - source and class, unless the event keeps the scope, class and recorded
 *   provenance kind of the version before (that version was judged when it
 *   landed): model, compaction or external content outside person scope
 *   (source isolation, ADR 0004 and 0007), a kind the scope's rule does not
 *   admit (a promotion is a write under the target's rule, ADR 0026), and a
 *   class the rule forbids;
 * - review, when the item lands active in a scope whose rule requires it: a
 *   write never leaves it active there (the gate stores a candidate); an
 *   update leaves it active only when the version before was active in the
 *   same scope; a promotion only by a reviewer, the owner accepting a
 *   semantic candidate in place in their own person scope (ADR 0049) or an
 *   actor who is not the owner, wrote no allowed write or update of the item
 *   or a version its lineage reaches (in the oracle's own replay), and is a
 *   member of the target.
 */
export function landingProblem(
  policy: Policy,
  actor: Actor,
  before: MemoryItem | undefined,
  e: MemoryEvent,
  history: readonly MemoryEvent[],
): { rule: LandingRule; why: string } | undefined {
  const item = e.item;
  if (e.decision !== "allow" || !item) return undefined;
  if (e.op !== "write" && e.op !== "update" && e.op !== "promote") return undefined;
  const at = level(item.scope) as string;
  const rule = policy.write.filter((r) => r.scope === at)[0];
  const kind = item.provenance.kind;
  const kept =
    before !== undefined &&
    before.scope === item.scope &&
    before.class === item.class &&
    before.provenance.kind === kind;
  if (!kept) {
    if (UNTRUSTED_KINDS.indexOf(kind) !== -1 && at !== "person")
      return { rule: "source", why: `source ${kind} content landed outside person scope` };
    if (rule !== undefined && rule.allowed_sources.indexOf(kind) === -1)
      return { rule: "source", why: `source ${kind} is not admitted in ${at} scope` };
    if (rule !== undefined && rule.forbidden_classes.indexOf(item.class) !== -1)
      return { rule: "class", why: `${item.class} items are forbidden in ${at} scope` };
  }
  if (rule === undefined || !rule.requires_review || item.status !== "active") return undefined;
  const activeHere =
    before !== undefined && before.status === "active" && before.scope === item.scope;
  if (e.op === "write")
    return { rule: "review", why: `a write left it active in ${at} scope, which requires review` };
  if (e.op === "update")
    return activeHere
      ? undefined
      : { rule: "review", why: `an update made it active in ${at} scope without a review` };
  const owner = before?.owner ?? item.owner;
  const accepts =
    actor.id === owner &&
    actor.level === "person" &&
    item.scope === actor.id &&
    before !== undefined &&
    before.scope === item.scope &&
    before.status === "candidate" &&
    item.class === "semantic";
  if (accepts) return undefined;
  if (actor.id === owner)
    return { rule: "review", why: `its owner approved it into ${at} scope, which requires review` };
  const items = replayed(history);
  const versions = new Set<string>();
  const queue = [item.id, ...item.lineage, ...(before?.lineage ?? [])];
  for (let id = queue.pop(); id !== undefined; id = queue.pop()) {
    if (versions.has(id)) continue;
    versions.add(id);
    queue.push(...(items.get(id)?.lineage ?? []));
  }
  for (const h of history)
    if (
      (h.op === "write" || h.op === "update") &&
      h.decision === "allow" &&
      h.actor === actor.id &&
      h.item_id !== null &&
      versions.has(h.item_id)
    )
      return { rule: "review", why: `a writer of it approved it into ${at} scope` };
  if (actor.memberships.indexOf(item.scope) === -1)
    return { rule: "review", why: `its approver is not a member of the ${at} scope it entered` };
  return undefined;
}

// Card TW11 (ADR 0069; a `decision` log entry records the change): the
// oracle's reading of a withhold, apart from policy/withhold.ts. A row holds
// back items of its person's own scope that the person owns: the one item it
// names, every item whose content is a record naming its facet, or, for a
// pause, all of them; it holds while the time is before its end, or always
// with none; it never holds an item back from its owner.

/** A withhold as the oracle reads it: the row's fields, as the caller saw it set. */
export interface WithholdShape {
  person: string;
  target: "item" | "facet" | "pause";
  item_id?: string;
  facet?: string;
  until?: string;
}

/**
 * Whether one of `rows` (those the caller saw set and not lifted, never the
 * plane's table) keeps `item` from `reader` at `at`.
 */
export function keptBack(
  rows: readonly WithholdShape[],
  reader: Pick<Actor, "id">,
  item: MemoryItem,
  at: string,
): boolean {
  if (reader.id === item.owner) return false;
  const named =
    typeof item.content === "object" && item.content !== null && !Array.isArray(item.content)
      ? (item.content as Record<string, unknown>).facet
      : undefined;
  for (const row of rows) {
    if (row.person !== item.owner || row.person !== item.scope) continue;
    if (row.until !== undefined && compareTimestamps(at, row.until) >= 0) continue;
    if (row.target === "pause") return true;
    if (row.target === "item" && row.item_id === item.id) return true;
    if (row.target === "facet" && named === row.facet) return true;
  }
  return false;
}

// Card TW62 (ADR 0071): an act only the person could make (a withdrawal, a
// seen mark, a release or resume, a confirmation, an answer or decline, an
// import or a key as theirs) an agent under their delegated authority now
// makes for them, accountably. The oracle's own reading of what makes it
// accountable, written apart from policy/person-acts.ts: the allowed event's
// reason ends with the words naming it the agent's act for that person on a
// quoted plan, and the surface attested it as delegated.

/** The words an agent's person act ends with, read by the oracle's own pattern. */
const AGENT_ACT_WORDS =
  /an agent's act for (\S+) under its delegated authority, on the plan ("(?:[^"\\]|\\.)*")(?:, which the person accepted when the client asked them)? \(card TW62\)$/;

/** The plan an allowed event names as an agent's person act for `person`, or undefined. */
export function agentActPlan(e: MemoryEvent, person: string): string | undefined {
  if (e.decision !== "allow") return undefined;
  const m = AGENT_ACT_WORDS.exec(e.reason);
  if (m === null || m[1] !== person) return undefined;
  try {
    const plan: unknown = JSON.parse(m[2] as string);
    return typeof plan === "string" && plan.trim() !== "" ? plan : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Why an allowed event an agent session made for `person` is not accountable
 * as card TW62 asks, or undefined: its reason names no plan for that person,
 * or its attestation (`method`, from event_attestations) is not delegated.
 */
export function agentActProblem(
  e: MemoryEvent,
  method: string | undefined,
  person: string,
): string | undefined {
  if (agentActPlan(e, person) === undefined)
    return `event ${e.seq} names no agent's act for ${person} on a plan (card TW62)`;
  if (method !== "delegated")
    return `event ${e.seq} is attested ${method ?? "by nothing"}, not delegated (card TW62)`;
  return undefined;
}

// Card GV10 (ADR 0073, decisions 2 and 30; a `decision` log entry records
// the change): the oracle's reading of clearance, written apart from
// policy/clearance.ts. Under a policy that sets `sensitivity.clearance` or
// `purposes.reach`, a reader other than an item's owner may be returned it
// only when, for the read's purpose, its clearance in the item's category
// is at least the item's level. The item's level is the higher of its label
// and the default for its scope's level and class (`normal` when none); its
// category is its label's, else the default's, else `general`, and must be
// one the policy declares (`general` alone when it declares none). The
// clearance in a category is the highest any entry for the purpose reaches
// there, the entries naming a group the reader belongs to when one does, else
// the entry for its level; every category at the top when the policy sets no
// clearance; and a purpose's reach caps it. It is not read by `readable`, so
// invariant 1's own draws are unchanged; the twelfth invariant
// (test/property/clearance.test.ts) judges the Plane by both.

const ORACLE_LEVELS = ["public", "normal", "private", "sensitive"];

/** Whether `reader`, reading for `purpose`, may be returned `item` under `policy`'s clearance. */
export function clearedFor(
  policy: Policy,
  reader: Pick<Actor, "id" | "level" | "memberships">,
  item: MemoryItem,
  purpose?: string,
): boolean {
  if (policy.sensitivity?.clearance === undefined && policy.purposes?.reach === undefined)
    return true;
  if (reader.id === item.owner) return true;
  const rank = (l: string | undefined) => (l === undefined ? -1 : ORACLE_LEVELS.indexOf(l));
  const fallback = (policy.sensitivity?.defaults ?? []).filter(
    (d) => d.scope === level(item.scope) && d.class === item.class,
  )[0];
  const stated = item.sensitivity;
  const floor = fallback?.level ?? "normal";
  const itemLevel = rank(stated) > rank(floor) ? (stated as string) : floor;
  const category = item.category ?? fallback?.category ?? "general";
  const declared = policy.sensitivity?.categories ?? ["general"];
  if (declared.indexOf(category) === -1) return false;
  let reach = -1;
  const entries = policy.sensitivity?.clearance;
  if (entries === undefined) reach = rank("sensitive");
  else {
    const mine = entries.filter((e) => e.purpose === purpose);
    let groups = mine.filter(
      (e) => e.member !== undefined && reader.memberships.indexOf(e.member) !== -1,
    );
    if (groups.length === 0) groups = mine.filter((e) => e.reader === reader.level);
    for (const e of groups) reach = Math.max(reach, rank(e.reach[category]));
  }
  if (purpose !== undefined)
    for (const r of policy.purposes?.reach ?? [])
      if (r.purpose === purpose && (r.category === undefined || r.category === category))
        reach = Math.min(reach, rank(r.level));
  return reach >= rank(itemLevel);
}

// Card GV34 (ADR 0073, decisions 17 and 30): the oracle's reading of a
// guard's audience, written apart from policy/clearance.ts. A guard whose
// answer a set of recipients (the asker and its audience) will see or hear
// may return an item only when every one of them may: invariant 1's
// `readable` admits it for each (by a readable scope or a live grant, before
// its ttl), and `clearedFor` admits it for each reading for the guard's
// purpose. Clearance per recipient is the lowest clearance among them, the
// owner apart, since an item's owner always reads it; so the oracle judges
// each recipient alone, never by computing that lowest clearance as the
// plane does. Status and validity are the item's own and judged by the
// plane's filter as for any read; a withhold is the caller's to judge
// (keptBack), since the oracle never reads the plane's table.

/** Whether every one of `recipients`, reading for `purpose` at `at`, may be returned `item`. */
export function audienceAdmits(
  policy: Policy,
  recipients: readonly Actor[],
  item: MemoryItem,
  at: string,
  purpose?: string,
): boolean {
  for (const r of recipients) {
    if (!readable(policy, r, item, at)) return false;
    if (!clearedFor(policy, r, item, purpose)) return false;
  }
  return true;
}
