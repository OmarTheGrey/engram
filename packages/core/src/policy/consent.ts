// Consent at the write gate (card E9.12 of the second absorb plan): a person
// declares opt-outs for their person scope, and no allowed write records
// content an active opt-out covers. Pure and deterministic, like the other
// evaluators: no clock (the window is judged at the time the caller passes),
// no store, no model. Off unless the policy has a `consent` block; absent in
// every registered preset and bundled profile, so today's behaviour.
//
// An opt-out (schema.ts `OptOut`) names a person scope and narrows by each
// field it sets: a topic, a provenance source, a window (`since` inclusive,
// `until` exclusive). One that sets none covers every write to the scope;
// one with only a window is Incognito. `except_topics` are its carve-outs: a
// write whose content names one is not covered by that opt-out.
//
// Which writes it judges (the decision entry
// docs/log/2026-11-28-e9-12-decision-which-writes.md): a write that records
// content into the scope or makes covered content live. That is a first
// write, whatever its status (a write landing retired still puts its content
// in the log and the store); a rewrite moving an item into the scope; a
// rewrite whose content differs from the projected item's (core's normal
// form, content-hash.ts), a retire carrying new content included; and a
// rewrite that makes the same content more live than it was: retired to
// candidate or active, or candidate to active (an un-retire, a promotion in
// place, an owner's acceptance). Only a rewrite in the same scope that keeps
// the content and makes it no more live passes unjudged: a plain retire, a
// close, a grant change, a confidence change. So a person can always retire
// what was recorded before they opted out, and nothing an opt-out covers is
// brought back to life while it is active.
//
// What it is not: a gate on writes, judged at the write's time. Content
// produced during an Incognito window and written after it (a store record
// adopted later, a session distilled or consolidated later) is judged at the
// later time; the pi session tree, the episodic record, is not under the gate
// at all. Consent is a control a cooperative writer meets, the person's own
// agent and tools, not a filter an adversarial writer cannot evade (see the
// matching limits below).
//
// How a topic matches (the decision entry
// docs/log/2026-11-28-e9-12-decision-topic-matches-words.md): items carry no
// topic field (finding docs/log/2026-11-28-e2-14-finding-consent-gaps-for-e9-12.md),
// so a topic is matched against the content's words: text NFKC-normalised,
// stripped of code points that render as nothing, and lower-cased, cut into words of letters, marks and digits, and the
// topic's words must appear consecutively within one string of the content
// (the text, or a key or string value of a record, or a procedure's body or
// one of its tools). Whole words only, no stemming: "health" matches "Health
// insurance" and "my health." but not "healthy". The rule is one a person
// can predict, and the reason names it. Its known evasions, stated and not
// closed: plurals and inflections ("bank accounts" escapes "bank account");
// a combining accent inside a word ("he\u0301alth" keeps its mark); joined
// compounds and camelCase ("healthcare", "bankAccount"); a digit glued to a
// word ("health2"); letters split by spaces or punctuation ("h.e.a.l.t.h");
// homoglyphs NFKC does not fold (Cyrillic U+0435 for "e"); a topic split across two
// writes; and toLowerCase is not full case folding ("STRASSE" is not
// "strasse" with a sharp s, U+00DF).
//
// The refusal (`engram/write/consent`) names the opt-out by its index and its
// fields, never the content: what a person asked not to be recorded is not
// repeated in the reason, and the denied event carries no item (plane/write.ts).
//
// Declared opt-outs (card TW40, ADR 0052's amendment of 2026-12-05). A
// person may also declare an opt-out of the same shape for their own person
// scope through the plane (`engram consent declare`, its route and its MCP
// tool), and withdraw it, without editing a policy file. A declared opt-out
// is a row of the side table `consent_opt_outs` (plane/consent.ts), never a
// policy field, and each declaration and withdrawal is one `gate` event. The
// gate judges declared opt-outs after the policy's own, with the same
// covers, window and liveness rules, when the plane hands it a lookup of the
// scope's rows (`declared`), and only for a write every other check allows;
// without one, or with no row, the gate is what it was. A refusal names a declared opt-out as `declared opt-out <id> of
// <scope>`, which no policy index can be confused with, and states its shape
// (a topic, a source, a window, carve-outs) but never its topic's words: the
// topic lives only in the row, which the person's offboarding deletes, while
// the events stay. Who declares and withdraws is `evaluateDeclaration` and
// `evaluateWithdrawal` below: the person, or since card TW62 an agent under
// their delegated authority, on a plan, recorded as the agent's act.
//
// Ported (ADR 0037, mode port; docs/absorbed.md): EverOS's `do_not_record`
// (`src/everos/memory/models.py`, Apache-2.0, EverMind-AI/EverOS at
// e594efe59cc6), a list of matters the owner asked not to be recorded, each a
// topic with the time it was declared, kept with the owner and consulted
// before anything is recorded. EverOS leaves the matching to its extractor
// model; here it is a deterministic rule, and carve-outs and a source and a
// window are added.
import type { Actor } from "../actor.ts";
import { contentHash } from "../content-hash.ts";
import type { Consent, MemoryItem, Policy } from "../schema.ts";
import { storable } from "../text.ts";
import { addSeconds, compareTimestamps } from "../time.ts";
import { type Delegation, planRefusal, plans } from "./person-acts.ts";

/** One opt-out, as the schema's `OptOut` admits it. */
export type OptOut = Consent["opt_outs"][number];

/**
 * An opt-out a person declared (card TW40): ADR 0052's fields and the row's
 * own: its id, who declared it, when, and the seq of the declaring event.
 */
export type DeclaredOptOut = OptOut & {
  id: string;
  declared_by: string;
  declared_at: string;
  declared_seq: number;
  /** Declared by an agent under its person's delegated authority (card TW40's review, F6). */
  agent: boolean;
  /** When the person saw an agent's declaration; absent until then. */
  seen_at?: string;
};

/**
 * The declared opt-outs of one person scope, as the plane reads them
 * (plane/consent.ts declaredLookup). The gate calls it only for a write
 * into a person scope that records content there, so a write it does not
 * judge reads nothing.
 */
export type DeclaredLookup = (scope: string) => readonly DeclaredOptOut[];

/** The rule of a write an opt-out refuses. */
export const CONSENT_ID = "engram/write/consent";
/** An allowed declaration (card TW40). */
export const CONSENT_DECLARE_ID = "engram/consent/declare";
/** An allowed withdrawal. */
export const CONSENT_WITHDRAW_ID = "engram/consent/withdraw";
/** A declaration or withdrawal by anyone but the person acting as user. */
export const CONSENT_OWNER_ID = "engram/consent/owner";
/** A withdrawal of an id that names no opt-out the actor declared. */
export const CONSENT_UNKNOWN_ID = "engram/consent/unknown";
/** A declaration identical to one the scope already holds. */
export const CONSENT_DUPLICATE_ID = "engram/consent/duplicate";
/** A declaration past the scope's limit of declared opt-outs. */
export const CONSENT_LIMIT_ID = "engram/consent/limit";
/** An agent's declaration with no end, or one further off than AGENT_DECLARATION_DAYS (card TW40's review, F6). */
export const CONSENT_AGENT_BOUND_ID = "engram/consent/agent-bound";
/** The person's mark that they saw an agent's declaration. */
export const CONSENT_SEEN_ID = "engram/consent/seen";

/**
 * The furthest end an agent's declaration may have, in days after it is
 * declared: an agent narrows its person's memory only for a while, and only
 * the person declares an opt-out with no end (card TW40's review, F6). A
 * constant, not a policy option: the Twin plan's options arrive in card TW39's
 * schema only, and this bound is the plane's.
 */
export const AGENT_DECLARATION_DAYS = 30;

/** The most opt-outs one person scope may hold declared at once. */
export const DECLARED_LIMIT = 64;
/** The longest topic or carve-out a declaration takes, in characters. */
export const TOPIC_LIMIT = 200;
/** The most carve-outs one declared opt-out takes. */
export const CARVE_OUT_LIMIT = 16;

/** A run of letters, combining marks and digits: one word. */
const WORD = /[\p{L}\p{M}\p{N}]+/gu;

/**
 * Code points that render as nothing (content-hash.ts reads them the same
 * way): removed before words are cut, so a zero-width joiner inside a word
 * does not hide it from a topic. The property covers the Hangul fillers
 * U+3164 and U+115F, which content-hash.ts also lists by name.
 */
const INVISIBLE = /\p{Default_Ignorable_Code_Point}/gu;

/** The words of `s`, NFKC-normalised without invisible code points and lower-cased, in order. */
export function words(s: string): string[] {
  return (
    s.normalize("NFKC").replace(INVISIBLE, "").normalize("NFKC").toLowerCase().match(WORD) ?? []
  );
}

/** Every string the content holds, each matched on its own: text, keys and values, a body and its tools. */
function strings(value: unknown, out: string[] = []): string[] {
  if (typeof value === "string") out.push(value);
  else if (typeof value === "number" || typeof value === "boolean") out.push(String(value));
  else if (Array.isArray(value)) for (const v of value) strings(v, out);
  else if (value !== null && typeof value === "object")
    for (const [k, v] of Object.entries(value)) {
      out.push(k);
      strings(v, out);
    }
  return out;
}

/** Do the words of `topic` appear consecutively in one string of `content`? A topic with no words matches nothing. */
export function namesTopic(content: MemoryItem["content"], topic: string): boolean {
  const want = words(topic);
  if (want.length === 0) return false;
  return strings(content).some((s) => {
    const have = words(s);
    for (let i = 0; i + want.length <= have.length; i++)
      if (want.every((w, j) => have[i + j] === w)) return true;
    return false;
  });
}

/**
 * Is `at` inside the opt-out's window: since <= at < until, either end open
 * when absent. With no time, every window counts as open: the side that
 * records nothing (every write path passes one; see consentRefusal).
 */
export function inWindow(o: OptOut, at: string | undefined): boolean {
  if (at === undefined) return true;
  return (
    (o.since === undefined || compareTimestamps(o.since, at) <= 0) &&
    (o.until === undefined || compareTimestamps(o.until, at) > 0)
  );
}

/** Does the opt-out cover `item`, written at `at`: every field it sets matches, and no carve-out does. */
export function covers(o: OptOut, item: MemoryItem, at: string | undefined): boolean {
  if (o.scope !== item.scope) return false;
  if (o.source !== undefined && o.source !== item.provenance.kind) return false;
  if (!inWindow(o, at)) return false;
  if (o.topic !== undefined && !namesTopic(item.content, o.topic)) return false;
  return !(o.except_topics ?? []).some((t) => namesTopic(item.content, t));
}

/** How live a status is: a retired item is read by no one, a candidate waits for review, an active item is read. */
const LIVENESS: Record<MemoryItem["status"], number> = { retired: 0, candidate: 1, active: 2 };

/**
 * Does the write record content into the item's scope, or make it live: a
 * first write (any status), a move into the scope, new content, or the same
 * content made more live than the projected item (an un-retire, candidate to
 * active)? False only for a same-scope, same-content rewrite that makes it no
 * more live.
 */
export function recordsContent(item: MemoryItem, existing: MemoryItem | undefined): boolean {
  if (existing === undefined || existing.scope !== item.scope) return true;
  if (contentHash(item.content) !== contentHash(existing.content)) return true;
  return LIVENESS[item.status] > LIVENESS[existing.status];
}

/** The opt-out as a reason names it: its fields, never the content. */
export function optOutText(o: OptOut): string {
  const parts = [
    ...(o.topic !== undefined ? [`topic "${o.topic}"`] : []),
    ...(o.source !== undefined ? [`source ${o.source}`] : []),
    ...(o.since !== undefined || o.until !== undefined
      ? [`window [${o.since ?? "open"}, ${o.until ?? "open"})`]
      : []),
    ...((o.except_topics ?? []).length > 0
      ? [`except topics ${(o.except_topics ?? []).map((t) => `"${t}"`).join(", ")}`]
      : []),
  ];
  return parts.length === 0 ? "every write" : parts.join(", ");
}

/** The first opt-out that covers the write, with its index, or null; null when the policy has no consent block. */
export function coveringOptOut(
  policy: Policy,
  item: MemoryItem,
  existing: MemoryItem | undefined,
  at: string | undefined,
): { index: number; optOut: OptOut } | null {
  const optOuts = policy.consent?.opt_outs ?? [];
  if (optOuts.length === 0 || !recordsContent(item, existing)) return null;
  const index = optOuts.findIndex((o) => covers(o, item, at));
  return index === -1 ? null : { index, optOut: optOuts[index] as OptOut };
}

/**
 * A declared opt-out as a reason names it (card TW40): its shape, never its
 * topic's or carve-outs' words, which live only in its row and are erased
 * with the person, while the events that name it stay.
 */
export function declaredText(o: OptOut): string {
  const carveOuts = (o.except_topics ?? []).length;
  const carved = `${carveOuts} carve-out${carveOuts === 1 ? "" : "s"}`;
  const parts = [
    ...(o.topic !== undefined
      ? [carveOuts > 0 ? `a topic with ${carved}` : "a topic"]
      : carveOuts > 0
        ? [carved]
        : []),
    ...(o.source !== undefined ? [`source ${o.source}`] : []),
    ...(o.since !== undefined || o.until !== undefined
      ? [`window [${o.since ?? "open"}, ${o.until ?? "open"})`]
      : []),
  ];
  return parts.length === 0 ? "every write" : parts.join(", ");
}

/**
 * The first declared opt-out that covers the write, or null (card TW40):
 * none when the caller gives no lookup, the item is not in a person scope,
 * or the write records nothing there (recordsContent); only then is the
 * lookup called, so a write consent does not judge reads no row.
 */
export function coveringDeclared(
  declared: DeclaredLookup | undefined,
  item: MemoryItem,
  existing: MemoryItem | undefined,
  at: string | undefined,
): DeclaredOptOut | null {
  if (declared === undefined || !item.scope.startsWith("person:")) return null;
  if (!recordsContent(item, existing)) return null;
  return declared(item.scope).find((o) => covers(o, item, at)) ?? null;
}

/**
 * Why an opt-out refuses the write, or null. `at` is the write's time, at
 * which the windows are judged: the plane's write and adoption paths pass
 * the event's time, and the promotion gate its own (policy/promotion.ts).
 * The policy's own opt-outs are judged first, word for word as before; then,
 * when the plane passes a lookup (card TW40), the opt-outs the person
 * declared for the item's scope.
 */
export function consentRefusal(
  policy: Policy,
  item: MemoryItem,
  existing: MemoryItem | undefined,
  at: string | undefined,
): string | null {
  const hit = coveringOptOut(policy, item, existing, at);
  if (hit === null) return null;
  return `consent.opt_outs[${hit.index}] of policy ${policy.id} (${optOutText(hit.optOut)}) covers this write to ${item.scope}: the person opted out of recording it, so nothing was stored`;
}

/**
 * Why an opt-out the person declared refuses the write, or null (card
 * TW40). The gate asks it last, of a write every other check allows
 * (evaluate.ts evaluateWrite), so the lookup reads the log only for a write
 * that would otherwise land.
 */
export function declaredRefusal(
  declared: DeclaredLookup,
  item: MemoryItem,
  existing: MemoryItem | undefined,
  at: string | undefined,
): string | null {
  const own = coveringDeclared(declared, item, existing, at);
  if (own === null) return null;
  return `declared opt-out ${own.id} of ${item.scope} (${declaredText(own)}), declared by ${own.declared_by} at ${own.declared_at}, covers this write to ${item.scope}: the person opted out of recording it, so nothing was stored`;
}

/** A decision on a declaration or a withdrawal (card TW40), before the plane records it. */
export interface ConsentDecision {
  decision: "allow" | "deny";
  /** The rule; on allow CONSENT_DECLARE_ID or CONSENT_WITHDRAW_ID. */
  policy_id: string;
  /** Why, in words; on allow, null: the plane states what it recorded. */
  reason: string | null;
  /**
   * The scope the event names, which decides who is shown it (visible.ts):
   * the person scope, or null for a refusal that must tell its maker
   * nothing about the scope (a non-owner, an id the actor did not declare).
   */
  scope: string | null;
  /** On a duplicate, the id of the opt-out already declared. */
  existing?: string;
}

/** The actor is the person whose scope `scope` is, in their own person context. */
function personOf(actor: Actor, scope: string): boolean {
  return actor.id === scope && actor.level === "person" && actor.memberships.includes(scope);
}

/** The two opt-outs ask the same: every field of ADR 0052's shape equal, carve-outs as a set. */
export function sameOptOut(a: OptOut, b: OptOut): boolean {
  const carve = (o: OptOut) => [...new Set(o.except_topics ?? [])].sort().join("\u0000");
  return (
    a.scope === b.scope &&
    a.topic === b.topic &&
    a.source === b.source &&
    a.since === b.since &&
    a.until === b.until &&
    carve(a) === carve(b)
  );
}

/**
 * What is wrong with a declaration's shape, as a surface reports it before
 * the log is touched (InvalidCallError): the loader's problems with an
 * opt-out (consentProblems: a topic with no word, a carve-out that removes
 * the topic, an empty window) and the limits of a declared one.
 */
export function declarationProblems(o: OptOut): string[] {
  const out = consentProblems({ consent: { opt_outs: [o] } } as Policy).map((p) =>
    `${p.path.slice(3).join(".")}: ${p.message}`.replace(/^: /, ""),
  );
  for (const t of [...(o.topic === undefined ? [] : [o.topic]), ...(o.except_topics ?? [])])
    if (t.length > TOPIC_LIMIT)
      out.push(`a topic or carve-out is longer than ${TOPIC_LIMIT} characters`);
    // Card GV72: kept in a column of its own, which would hold other words than these.
    else if (!storable(t))
      out.push("a topic or carve-out holds U+0000 or half of a surrogate pair");
  if ((o.except_topics ?? []).length > CARVE_OUT_LIMIT)
    out.push(`except_topics holds more than ${CARVE_OUT_LIMIT} carve-outs`);
  return out;
}

/**
 * Whether an agent's declaration goes beyond the bound card TW40 sets it:
 * no end, or one more than AGENT_DECLARATION_DAYS after `at` (card TW62
 * makes such a declaration a person act, on a plan).
 */
export function beyondAgentBound(optOut: OptOut, at: string | undefined): boolean {
  const limit = at === undefined ? undefined : addSeconds(at, AGENT_DECLARATION_DAYS * 86_400);
  return (
    optOut.until === undefined || (limit != null && compareTimestamps(optOut.until, limit) > 0)
  );
}

/**
 * The declaration rule (card TW40, ADR 0052's amendment). Only the person
 * whose scope it is declares an opt-out for it, from their own person
 * context, acting as user: the CLI's own user, a served key's user, or an
 * agent under delegated authority, which acts for its person as user and
 * is attested as delegated (ADR 0060, decision 4), since an opt-out only
 * narrows what is recorded. Anyone else is refused under CONSENT_OWNER_ID,
 * a non-owner with no scope named; an identical opt-out already declared is
 * refused naming it; a scope holding DECLARED_LIMIT is refused.
 */
export function evaluateDeclaration(
  actor: Actor,
  optOut: OptOut,
  existing: readonly DeclaredOptOut[],
  options: {
    delegated?: boolean;
    at?: string;
    /** The plan named, for an agent's declaration beyond its bound (card TW62). */
    plan?: string;
    /** The plan the plane words for this declaration beyond the bound. */
    beyond?: string;
  } = {},
): ConsentDecision {
  const scope = optOut.scope;
  if (!personOf(actor, scope))
    return {
      decision: "deny",
      policy_id: CONSENT_OWNER_ID,
      reason: `${actor.id} cannot declare an opt-out for ${scope}: only the person whose scope it is declares its opt-outs, from their own person context`,
      scope: null,
    };
  if (actor.source !== "user")
    return {
      decision: "deny",
      policy_id: CONSENT_OWNER_ID,
      reason: `${actor.id} acts with source ${actor.source ?? "none"}; only the person acting as user declares an opt-out of ${scope} (an agent under delegated authority acts as user for its person)`,
      scope,
    };
  // An agent under delegated authority narrows its person's memory for a
  // while only; an opt-out with no end, or one ending further off than
  // AGENT_DECLARATION_DAYS, is the person's (card TW40's review, F6), which
  // since card TW62 the agent declares for them on a plan.
  if (options.delegated === true) {
    const beyond = beyondAgentBound(optOut, options.at);
    // Card TW62: beyond the bound the declaration is a person act, made for
    // the person on the plan the plane words; with no plan it is refused as before.
    if (beyond && options.plan === undefined)
      return {
        decision: "deny",
        policy_id: CONSENT_AGENT_BOUND_ID,
        reason: `an agent declares an opt-out of ${scope} for its person with an end at most ${AGENT_DECLARATION_DAYS} days after it is declared; one with no end or a later one is a person act, which an agent makes for its person only on a plan (card TW62)`,
        scope,
      };
    if (beyond) {
      const r = planRefusal(scope, options.plan, options.beyond ?? null);
      if (r !== null) return { decision: "deny", policy_id: r.policy_id, reason: r.reason, scope };
    }
  }
  const same = existing.find((o) => sameOptOut(o, optOut));
  if (same !== undefined)
    return {
      decision: "deny",
      policy_id: CONSENT_DUPLICATE_ID,
      reason: `${scope} already holds this opt-out, declared as ${same.id}; nothing was added`,
      scope,
      existing: same.id,
    };
  if (existing.length >= DECLARED_LIMIT)
    return {
      decision: "deny",
      policy_id: CONSENT_LIMIT_ID,
      reason: `${scope} already holds ${existing.length} declared opt-outs, the most one person scope may hold (${DECLARED_LIMIT}); withdraw one first`,
      scope,
    };
  return { decision: "allow", policy_id: CONSENT_DECLARE_ID, reason: null, scope };
}

/**
 * The withdrawal rule (card TW40, as card TW62 opens it). An id that names
 * no opt-out of the actor's own person scope is answered alike whether it
 * names another person's or none, with no scope, so a withdrawal tells
 * nobody what another person declared. Only the person acting as user lifts
 * their own opt-out: the person themself, or an agent under their delegated
 * authority, which acts for its person as user (ADR 0060, decision 4) and,
 * since card TW62, may lift one: an act the person may make, the agent
 * completes for them, on a plan naming the opt-out as it stands
 * (person-acts.ts), recorded as the agent's act and a notice to the person
 * until seen. The content actor and a model key stay refused by their source.
 */
export function evaluateWithdrawal(
  actor: Actor,
  optOutId: string,
  row: DeclaredOptOut | undefined,
  delegation: Delegation = {},
): ConsentDecision {
  if (row === undefined || !personOf(actor, row.scope))
    return {
      decision: "deny",
      policy_id: CONSENT_UNKNOWN_ID,
      reason: `${actor.id} has no declared opt-out ${optOutId}; nothing was withdrawn`,
      scope: null,
    };
  if (actor.source !== "user")
    return {
      decision: "deny",
      policy_id: CONSENT_OWNER_ID,
      reason: `${actor.id} acts with source ${actor.source ?? "none"}; only the person acting as user withdraws an opt-out of ${row.scope}, or an agent under their delegated authority, which acts as user for its person`,
      scope: row.scope,
    };
  const plan = delegatedPlan(
    row.scope,
    delegation,
    plans.consentWithdraw(row, delegation.planSeqs !== false),
  );
  if (plan !== null) return plan;
  return { decision: "allow", policy_id: CONSENT_WITHDRAW_ID, reason: null, scope: row.scope };
}

/** A delegated act's plan refusal as a consent decision, or null (card TW62). */
function delegatedPlan(
  scope: string,
  delegation: Delegation,
  expected: string,
): ConsentDecision | null {
  if (delegation.delegated !== true) return null;
  const r = planRefusal(scope, delegation.plan, expected);
  return r === null ? null : { decision: "deny", policy_id: r.policy_id, reason: r.reason, scope };
}

/** Do the words `part` occur consecutively in `whole`? */
function within(part: readonly string[], whole: readonly string[]): boolean {
  for (let i = 0; i + part.length <= whole.length; i++)
    if (part.every((w, j) => whole[i + j] === w)) return true;
  return false;
}

/**
 * What the loader reports in a consent block (policy/load.ts): an opt-out
 * that could never cover a write, which is a mistake to report rather than a
 * rule to apply. A topic or carve-out with no word matches nothing; a window
 * whose end is not after its start holds no instant; a carve-out whose words
 * are the topic's, or a consecutive part of them, removes every write the
 * topic covers.
 */
export function consentProblems(policy: Policy): { path: (string | number)[]; message: string }[] {
  const out: { path: (string | number)[]; message: string }[] = [];
  (policy.consent?.opt_outs ?? []).forEach((o, i) => {
    const at = ["consent", "opt_outs", i];
    if (o.topic !== undefined && words(o.topic).length === 0)
      out.push({
        path: [...at, "topic"],
        message: `topic "${o.topic}" has no word (letters or digits), so it would match no write`,
      });
    (o.except_topics ?? []).forEach((t, j) => {
      if (words(t).length === 0)
        out.push({
          path: [...at, "except_topics", j],
          message: `except topic "${t}" has no word (letters or digits), so it would carve out nothing`,
        });
      else if (o.topic !== undefined && within(words(t), words(o.topic)))
        out.push({
          path: [...at, "except_topics", j],
          message:
            words(t).join(" ") === words(o.topic).join(" ")
              ? `except topic "${t}" is the opt-out's own topic, so the opt-out would cover no write`
              : `except topic "${t}" is part of the topic "${o.topic}", so every write the topic covers is carved out and the opt-out would cover no write`,
        });
    });
    if (o.since !== undefined && o.until !== undefined && compareTimestamps(o.until, o.since) <= 0)
      out.push({
        path: [...at, "until"],
        message: `until ${o.until} is not after since ${o.since}, so the window holds no instant`,
      });
  });
  return out;
}

/**
 * The seen rule (card TW40's review, F6, as card TW62 opens it): the person,
 * acting as user, marks that they saw a declaration of their scope (an
 * agent's, which the list shows as a notice until then); since card TW62 an
 * agent under their delegated authority may too, on a plan naming the
 * opt-out as it stands, attested as delegated. An id naming no opt-out of
 * the actor's own scope is answered as for a withdrawal.
 */
export function evaluateSeen(
  actor: Actor,
  optOutId: string,
  row: DeclaredOptOut | undefined,
  delegation: Delegation = {},
): ConsentDecision {
  if (row === undefined || !personOf(actor, row.scope))
    return {
      decision: "deny",
      policy_id: CONSENT_UNKNOWN_ID,
      reason: `${actor.id} has no declared opt-out ${optOutId}; nothing was marked seen`,
      scope: null,
    };
  if (actor.source !== "user")
    return {
      decision: "deny",
      policy_id: CONSENT_OWNER_ID,
      reason: `${actor.id} acts with source ${actor.source ?? "none"}; only the person acting as user marks an opt-out of ${row.scope} seen, or an agent under their delegated authority`,
      scope: row.scope,
    };
  const plan = delegatedPlan(
    row.scope,
    delegation,
    plans.consentSeen(row, delegation.planSeqs !== false),
  );
  if (plan !== null) return plan;
  // Card TW62's second review, finding C: an agent's mark leaves the
  // declaration listed until the person's own (ADR 0071 decision 6), so a
  // second agent mark, or one after the person's, adds nothing and is refused.
  if (delegation.delegated === true && row.seen_at !== null && row.seen_at !== undefined)
    return {
      decision: "deny",
      policy_id: CONSENT_SEEN_ID,
      reason: `declared opt-out ${row.id} of ${row.scope} was already marked seen at ${row.seen_at}; an agent marks it seen once, and only ${row.scope}'s own mark ends its notice`,
      scope: row.scope,
    };
  return { decision: "allow", policy_id: CONSENT_SEEN_ID, reason: null, scope: row.scope };
}
