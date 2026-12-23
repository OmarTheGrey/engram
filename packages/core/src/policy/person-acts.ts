// The person-only acts an agent completes for its person (card TW62, ADR
// 0071, on the lead's words of 2026-12-09: "Any person only acts must be
// doable through the mcp, I said it must have everything no exceptions").
// Pure: no clock, no store, no model.
//
// Eight acts were left to the person by ADR 0063 (decision 5) and ADR 0065
// (decision 8 and its amendments): a shareable import that is the person's
// own (card TW1), a key that outranks the agent (card TW38), confirming a
// guess (card TW8), completing another person's offboarding (card TW28, not
// built), the person's consent to a bounded component (cards TW45 and the
// rest, not built), withdrawing an opt-out and marking an agent's declaration
// seen (card TW40), releasing a withhold and resuming after a pause (card
// TW11), and answering, granting for or declining a question asked of the
// person (card TW16). An agent under delegated authority (ADR 0060, decision
// 4: the authority actor, the person with source user, or a key marked for
// delegation) now completes each of them. What took the place of the
// refusal is accountability, not prevention:
//
// - a plan before the act: under delegation each act names the plan it was
//   made on, in core's words for its subject as it stands (`plans`, below),
//   which the MCP tool showed with its confirm token. A delegated act that
//   names no plan is refused (`engram/delegated/plan`), and one whose plan no
//   longer names its subject as it stands (another version, another seq) is
//   refused (`engram/delegated/stale`). Both are asked last, of an act every
//   other rule allows, so a refusal for any other reason reads as before;
// - its reason names it as the agent's act for its person, with the plan and
//   whether the person accepted it when the client asked them (`clause`);
//   the surface attests the event `delegated` (ADR 0060, decision 5);
// - a notice to the person until it is marked seen (plane/notices.ts, a
//   projection over the log that reads the clause back, `clauseIn`).
//
// A person's own act (not delegated) names no plan, carries no clause and
// raises no notice: it is byte for byte what it was.
import { strictContentHash } from "../content-hash.ts";
import { markOwnClause } from "../reason-context.ts";

/** An agent's person act with no plan named (card TW62). */
export const DELEGATED_PLAN_ID = "engram/delegated/plan";
/** An agent's person act whose plan no longer names its subject as it stands. */
export const DELEGATED_STALE_ID = "engram/delegated/stale";
/** A notice of an agent's act marked seen. */
export const NOTICE_SEEN_ID = "engram/notice/seen";
/** A mark of a notice the actor has not got. */
export const NOTICE_UNKNOWN_ID = "engram/notice/unknown";
/** A key that outranks the agent, made for its person and recorded. */
export const KEY_MINTED_ID = "engram/key/minted";
/** A key record by anyone but the person, for anyone but the person or their import actor. */
export const KEY_OWNER_ID = "engram/key/owner";
/** A key record naming an id no key file holds as described (card TW62's review, finding 7). */
export const KEY_UNKNOWN_ID = "engram/key/unknown";
/** A seen mark of a key's own notice made with that key (card TW62's review, finding 1). */
export const NOTICE_OWN_KEY_ID = "engram/notice/own-key";
/** An import as the person by anyone but a person in their own person context (card TW62's review). */
export const IMPORT_PERSON_ID = "engram/import/person";

/** Every rule id this card decides under, for the dogfood report's list. */
export const PERSON_ACT_RULE_IDS: readonly string[] = [
  DELEGATED_PLAN_ID,
  DELEGATED_STALE_ID,
  IMPORT_PERSON_ID,
  KEY_MINTED_ID,
  KEY_OWNER_ID,
  KEY_UNKNOWN_ID,
  NOTICE_OWN_KEY_ID,
  NOTICE_SEEN_ID,
  NOTICE_UNKNOWN_ID,
];

/** The acts a notice names, by the first words of their plans. */
export const PERSON_ACTS = [
  "import",
  "key",
  "confirm",
  "consent-declare",
  "consent-withdraw",
  "consent-seen",
  "withhold-set",
  "withhold-pause",
  "withhold-release",
  "withhold-resume",
  "ask-answer",
  "ask-decline",
  "notice-seen",
  // Card TW18 (ADR 0071's section of 2026-12-09): the owner's hold of a twin's answer.
  "hold-mark",
  "hold-unmark",
  "hold-release",
  "hold-edit",
  "hold-decline",
  // Card GV50, item 4 (ADR 0071's amendment of 2026-12-23): an offboarding.
  "offboard",
] as const;
export type PersonAct = (typeof PERSON_ACTS)[number];

/** The acts that mark a notice seen: they raise no notice of their own, or no notice could end. */
export const SEEN_ACTS: ReadonlySet<PersonAct> = new Set(["consent-seen", "notice-seen"]);

/**
 * How a surface asked the person in the client (ADR 0067, decision 6):
 * recorded, never required. `elicitation` is the in-process MCP session's
 * own record that its client answered accept; `claimed` is the same said by
 * a request over HTTP, which the plane records as the surface's claim, not
 * as the person's acceptance (card TW62's review, finding 4).
 */
export type Asked = "elicitation" | "claimed";

/** What a surface tells core of a person act (card TW62). */
export interface Delegation {
  /**
   * The act is an agent's under the person's delegated authority: a key
   * marked for delegation, or the MCP server's authority client. Set by the
   * surface from what it knows, never from a request body.
   */
  delegated?: boolean;
  /** The plan the act was shown and confirmed on (the MCP tool's confirm token binds it). */
  plan?: string;
  /** The client asked the person and the person accepted, or a surface says so. */
  asked?: Asked;
  /**
   * The act was made with a key an agent made for the person (card TW62's
   * review, finding 1): the plan that key was made on. A seen mark of that
   * key's own notice made with it is refused.
   */
  viaKey?: string;
  /**
   * Whether the act's plan names the seq that set its row: set by the plane
   * from PlaneDeps.planSeqs (card GV31), never by a surface; unset, it does.
   */
  planSeqs?: boolean;
}

/** The longest plan a reason carries, in characters. */
export const PLAN_MAX = 600;

/** A held answer's edit as its plan names it (card TW18): the prose and what it lists. */
export interface HeldEditReply {
  answer: string;
  citations?: readonly string[];
  gaps?: readonly string[];
  conflicts?: readonly { item_ids: readonly string[]; note: string }[];
}

/** The edit as one record, absent lists empty, so the same reply is named the same way however it is sent. */
const editRecord = (r: HeldEditReply) => ({
  answer: r.answer,
  citations: [...(r.citations ?? [])],
  gaps: [...(r.gaps ?? [])],
  conflicts: (r.conflicts ?? []).map((c) => ({ item_ids: [...c.item_ids], note: c.note })),
});

/**
 * The clause naming the seq that set a row, or none when `seqs` is false
 * (card GV31: PlaneDeps.planSeqs, the server's responses.noninterference),
 * the row's id naming it alone.
 */
const setAt = (verb: "set" | "declared", seq: number, seqs: boolean) =>
  seqs ? `, ${verb} at seq ${seq}` : "";

/** The plans core words for each act's subject as it stands; the MCP tool shows the same words. */
export const plans = {
  consentWithdraw: (o: { id: string; scope: string; declared_seq: number }, seqs = true) =>
    `withdraw opt-out ${o.id} of ${o.scope}${setAt("declared", o.declared_seq, seqs)}`,
  consentSeen: (o: { id: string; scope: string; declared_seq: number }, seqs = true) =>
    `mark opt-out ${o.id} of ${o.scope} seen${setAt("declared", o.declared_seq, seqs)}`,
  release: (r: { id: string; person: string; set_seq: number }, seqs = true) =>
    `release withhold ${r.id} of ${r.person}${setAt("set", r.set_seq, seqs)}`,
  resume: (r: { id: string; person: string; set_seq: number }, seqs = true) =>
    `resume the twin of ${r.person}: lift pause ${r.id}${setAt("set", r.set_seq, seqs)}`,
  confirm: (i: { id: string; version: number; owner: string }) =>
    `confirm guess ${i.id} v${i.version} as the own statement of ${i.owner}`,
  answerNote: (
    q: { id: string; version: number },
    asker: string,
    note: string,
    expires: string | undefined,
  ) =>
    `answer question ${q.id} v${q.version} of ${asker} with a note ${strictContentHash(note)}${expires === undefined ? "" : `, until ${expires}`}`,
  answerGrant: (
    q: { id: string; version: number },
    asker: string,
    item: { id: string; version: number },
    expires: string | undefined,
  ) =>
    `answer question ${q.id} v${q.version} of ${asker} with a grant of item ${item.id} v${item.version}${expires === undefined ? "" : `, until ${expires}`}`,
  decline: (q: { id: string; version: number }, asker: string) =>
    `decline question ${q.id} v${q.version} of ${asker}`,
  import: (person: string, rows: number, source: string) =>
    `import ${rows} row${rows === 1 ? "" : "s"} of ${source} as the own of ${person}, by import:${person}`,
  key: (actor: string, source: string, expires: string) =>
    `make a key of source ${source} for ${actor}, expiring ${expires}, which outranks the agent`,
  noticeSeen: (id: string) => `mark notice ${id} seen`,
  // An agent's declaration or withhold beyond the bound card TW40 and card
  // TW11 set an agent (no end, an end more than 30 days on, a sensitive
  // withhold): worded from the request, never from the window the plane
  // makes from its own clock, so the plan shown is the plan judged.
  declare: (scope: string, shape: string, end: string) =>
    `declare an opt-out of ${scope} (${shape}), ${end}, beyond an agent's bound`,
  withhold: (person: string, what: string, level: string, end: string) =>
    `withhold ${what} of ${person} at level ${level}, ${end}, beyond an agent's bound`,
  pause: (person: string, end: string) =>
    `pause the twin of ${person}, ${end}, beyond an agent's bound`,
  // Card TW18: a review-first mark (`what` in the hold's own words), its
  // clearing, and a held answer at its version, released, edited (the
  // new prose by its hash) or declined.
  holdMark: (person: string, what: string) => `hold for review ${what} of ${person}`,
  holdUnmark: (m: { id: string; person: string; set_seq: number }, seqs = true) =>
    `clear review-first mark ${m.id} of ${m.person}${setAt("set", m.set_seq, seqs)}`,
  holdRelease: (h: { id: string; version: number }, asker: string) =>
    `release held answer ${h.id} v${h.version} to ${asker}`,
  // The whole reply is named (the fold review): its gaps and conflicts are
  // rendered into the delivered text, so the plan covers every word sent.
  holdEdit: (h: { id: string; version: number }, asker: string, reply: HeldEditReply) =>
    `edit held answer ${h.id} v${h.version} to ${asker} as ${strictContentHash(editRecord(reply))}`,
  holdDecline: (h: { id: string; version: number }, asker: string) =>
    `decline held answer ${h.id} v${h.version} to ${asker}`,
  // Card GV50, item 4: an offboarding, as it stands: how many items of the
  // person scope it erases, the sha256 of their ids (its review: a set that
  // changes under the same count goes stale) and each role handed over, in
  // the request's order.
  offboard: (
    person: string,
    subject: { items: number; ids: string },
    handover: readonly { scope: string; successor: string }[],
  ) =>
    `offboard ${person}: erase ${subject.items} item${subject.items === 1 ? "" : "s"} of ${person} (ids ${subject.ids})${handover.length === 0 ? "" : `, handing over ${handover.map((h) => `${h.scope} to ${h.successor}`).join(", ")}`}; this cannot be undone`,
} as const;

/** How a declaration's, a withhold's or a pause's end is worded in its plan: as requested. */
export function endWords(until: string | undefined, forSeconds: number | undefined): string {
  if (until !== undefined) return `until ${until}`;
  if (forSeconds !== undefined) return `for ${forSeconds} seconds`;
  return "with no end";
}

/** The act a plan names, by its first words; undefined for none. */
export function actOfPlan(plan: string): PersonAct | undefined {
  if (plan.startsWith("withdraw opt-out ")) return "consent-withdraw";
  if (plan.startsWith("mark opt-out ")) return "consent-seen";
  if (plan.startsWith("release withhold ")) return "withhold-release";
  if (plan.startsWith("resume the twin of ")) return "withhold-resume";
  if (plan.startsWith("confirm guess ")) return "confirm";
  if (plan.startsWith("declare an opt-out ")) return "consent-declare";
  if (plan.startsWith("withhold ")) return "withhold-set";
  if (plan.startsWith("pause the twin of ")) return "withhold-pause";
  if (plan.startsWith("answer question ")) return "ask-answer";
  if (plan.startsWith("decline question ")) return "ask-decline";
  if (plan.startsWith("import ")) return "import";
  if (plan.startsWith("make a key ")) return "key";
  if (plan.startsWith("mark notice ")) return "notice-seen";
  if (plan.startsWith("hold for review ")) return "hold-mark";
  if (plan.startsWith("clear review-first mark ")) return "hold-unmark";
  if (plan.startsWith("release held answer ")) return "hold-release";
  if (plan.startsWith("edit held answer ")) return "hold-edit";
  if (plan.startsWith("decline held answer ")) return "hold-decline";
  if (plan.startsWith("offboard ")) return "offboard";
  return undefined;
}

const ASKED_WORDS = ", which the person accepted when the client asked them";
const CLAIMED_WORDS =
  ", which the calling surface says the person accepted when its client asked them";

/**
 * The words a delegated person act's reason ends with: whose act it was, the
 * plan it was made on, and whether the client asked the person. A reason
 * ends with it only where the plane appended it; no reason the plane writes
 * ends with words a caller chose.
 */
export function clause(person: string, plan: string, asked?: Asked): string {
  const words = `; an agent's act for ${person} under its delegated authority, on the plan ${JSON.stringify(plan)}${asked === "elicitation" ? ASKED_WORDS : asked === "claimed" ? CLAIMED_WORDS : ""} (card TW62)`;
  // Card TW62's second review, finding B: core's own words, marked as such.
  markOwnClause(words);
  return words;
}

/** The clause with no leading separator, for a reason that is the clause alone. */
export const clauseWords = (person: string, plan: string, asked?: Asked): string =>
  clause(person, plan, asked).slice(2);

const CLAUSE =
  /;? ?an agent's act for (\S+) under its delegated authority, on the plan ("(?:[^"\\]|\\.)*")(, which the person accepted when the client asked them|, which the calling surface says the person accepted when its client asked them)? \(card TW62\)$/;

/** What a reason's clause says, or null when the reason ends with none. */
export function clauseIn(
  reason: string,
): { person: string; plan: string; asked: boolean; claimed: boolean; at: number } | null {
  const m = CLAUSE.exec(reason);
  if (m === null) return null;
  let plan: unknown;
  try {
    plan = JSON.parse(m[2] as string);
  } catch {
    return null;
  }
  if (typeof plan !== "string") return null;
  return {
    person: m[1] as string,
    plan,
    asked: m[3] === ASKED_WORDS,
    claimed: m[3] === CLAIMED_WORDS,
    at: m.index,
  };
}

/** The reason without its clause, for a reader that parses what comes before it. */
export function withoutClause(reason: string): string {
  const c = clauseIn(reason);
  return c === null ? reason : reason.slice(0, c.at);
}

/** A delegated act's refusal for its plan, or null when the plan holds. */
export interface PlanRefusal {
  policy_id: string;
  reason: string;
}

/**
 * Why a delegated act's plan does not hold, or null: none was named, or it
 * is not `expected`, the plan core words for the act's subject as it stands.
 * `expected` null checks the form only (an import, a key: core sees neither
 * the bundle's bytes nor the key file), by `form`.
 */
export function planRefusal(
  person: string,
  given: string | undefined,
  expected: string | null,
  form?: (plan: string) => boolean,
): PlanRefusal | null {
  if (given === undefined || given.trim() === "")
    return {
      policy_id: DELEGATED_PLAN_ID,
      reason: `an agent acting for ${person} under its delegated authority names the plan its act was confirmed on (card TW62): ${expected === null ? "a plan of this act" : JSON.stringify(expected)}; nothing was done`,
    };
  if (given.length > PLAN_MAX || /[\r\n]/.test(given))
    return {
      policy_id: DELEGATED_PLAN_ID,
      reason: `the plan named is not one core words: it is longer than ${PLAN_MAX} characters or spans lines; nothing was done`,
    };
  if (expected !== null ? given !== expected : form !== undefined && !form(given))
    return {
      policy_id: DELEGATED_STALE_ID,
      reason:
        expected === null
          ? `the plan ${JSON.stringify(given)} does not name this act for ${person}; nothing was done: ask for a fresh plan`
          : `the plan ${JSON.stringify(given)} no longer names what this act would change, which is now ${JSON.stringify(expected)}; nothing was done: ask for a fresh plan and confirm that`,
    };
  return null;
}

/** Whether a surface's delegation names a plan or an answer only a delegated act may state. */
export function delegationProblem(method: string, d: Delegation): string | null {
  if (d.asked !== undefined && d.asked !== "elicitation" && d.asked !== "claimed")
    return `${method}: invalid asked ${JSON.stringify(d.asked)}`;
  if (d.asked !== undefined && d.delegated !== true)
    return `${method}: asked is stated only by a surface acting under delegation (the MCP agent profile); the person's own act needs no asking`;
  if (d.plan !== undefined && typeof d.plan !== "string") return `${method}: a plan is text`;
  return null;
}
