// Card GV31 (ADR 0047's amendment): the declared list. For an asker A and
// two logs that agree on everything A may read, every route of the route
// table answers A byte for byte alike outside the fields listed here. Each
// entry names a route, a field path in its answer and why that field still
// depends on what A may not read; `under` says what the option
// `responses.noninterference` (engram serve --noninterference) does with it:
// `removed`, the field leaves every answer of that route (it changes no
// decision), or `kept`, the field stays because removing it would change a
// decision or the answer's meaning. An entry with `when` applies only to a
// request of that kind. The list is part of the contract: a route added to
// the table without an entry here fails packages/server/test/noninterference.test.ts,
// and `engram doctor --disclosure` prints it.
//
// A field path is dot separated; `name[]` is every element of an array
// field, `*` any one key and `**` any depth.

/**
 * A kind of request an entry is limited to: `hidden-id`, a request naming an
 * id that only the other log holds (a UUIDv7 no answer to A ever named);
 * `seq-addressed`, a request naming a position of the log (an event seq).
 */
export type When = "hidden-id" | "seq-addressed";

/**
 * What the option does with a declared field: `removed`, taken out of every
 * answer of the route; `redacted`, a text field kept with every match of
 * `pattern` taken out of it; `nulled`, answered null (an id field an event
 * must carry); `kept`, left as it is (the entry says why); `refused`, the
 * request kind `when` names is refused (400) under the option.
 */
export type Under = "removed" | "redacted" | "nulled" | "kept" | "refused";

/** One field of one route's answer that may still differ, and why. */
export interface DisclosedField {
  field: string;
  reason: string;
  under: Under;
  when?: When;
  /** For `redacted`: what is taken out of the text (a regular expression, every match). */
  pattern?: string;
}

/** One entry of the flattened list. */
export interface Disclosure extends DisclosedField {
  route: string;
}

/** Why a seq leaks, and why the option may remove it. */
const SEQ =
  "an event's seq is the log's dense position (appendEvent gives the next integer), so two of the asker's answers tell it how many events others appended between them; no decision reads a seq back from an answer";
/** The entry of every route whose answer carries an event or a side row with its seq. */
const seq: DisclosedField = { field: "**.seq", under: "removed", reason: SEQ };
/** A side row's seq under another name (a withhold's set_seq, an opt-out's declared_seq). */
const setSeq: DisclosedField = {
  field: "**.set_seq",
  under: "removed",
  reason: `the seq of the event that set the asker's own withhold or pause: ${SEQ}`,
};
const declaredSeq: DisclosedField = {
  field: "**.declared_seq",
  under: "removed",
  reason: `the seq of the event that declared the asker's own opt-out: ${SEQ}`,
};
/** A request naming an id only the other log holds, refused alike by most routes, not by the write gate. */
const heldId = (field: string): DisclosedField => ({
  field,
  under: "kept",
  when: "hidden-id",
  reason:
    "the write gate decides against the item held under the id (engram/write/membership: the id is held by an item the writer cannot access; engram/write/erased after an offboarding), where a new id is written; the decision itself moves, so the field stays. The ids are UUIDv7s no answer to the asker names, so the asker learns this only by guessing one",
});
/** A request naming a position of the log: refused under the option. */
const seqAddressed = (field: string): DisclosedField => ({
  field,
  under: "refused",
  when: "seq-addressed",
  reason:
    "a request naming a log position (after, seqs, a diff point as a seq) is answered from where others' events fall around it; the option gives no asker a seq, so such a request is refused (400) and answers alike",
});

/**
 * The declared list by route id. Every route of the table has an entry; an
 * empty one says the route answers A alike whatever A may not read.
 */
export const DISCLOSURE: Readonly<Record<string, readonly DisclosedField[]>> = {
  write: [
    seq,
    heldId("**"),
    ...["item", "event.decision", "event.reason", "event.policy_id", "event.item"].map(
      (field): DisclosedField => ({
        field,
        under: "kept",
        reason:
          "under trust.protect_trusted a write that would have to evict a more trusted item is refused (budgetRefusal, card E2.11): the refusal tells a writer the scope is full, counting nothing when it may not read the scope (P4-4); the decision itself moves, so it stays (making a budget refusal blind is out of card GV31's scope)",
      }),
    ),
    {
      field: "retention",
      under: "kept",
      reason:
        "a landing write runs the budget check of its scope and class (card E2.4) and answers the evictions it caused: in a scope the writer may write to but not read, how many items others hold there decides whether an eviction happens at all; the evictions are decisions, so how many there were stays",
    },
    {
      field: "retention[].item_id",
      under: "nulled",
      reason:
        "each eviction names its victim's id, and in a scope the writer may write to but not read (a read matrix that denies its level the scope) the victim is an item the writer was never shown, which card GV31's property found; its reason already counts nothing there (P4-4); the option answers the id null, the eviction itself standing",
    },
  ],
  checkWrite: [heldId("decision"), heldId("reason"), heldId("policy_id")],
  read: [seq],
  readById: [seq],
  guard: [
    {
      field: "filtered",
      under: "kept",
      reason:
        "card GV1: the read's own count of the items in the asker's reach that match the question and that the read filter removed (outside the validity window, past their ttl); it moves with an item the asker reaches but is not returned, never with one it cannot reach",
    },
    {
      field: "adoption.age_ms",
      under: "kept",
      reason:
        "card GV1's follow-up: the background adoption's age in whole seconds, the same for every asker of the server at one moment; across many calls it can show roughly how long a pass over the store owner's scope takes, which grows with what the owner holds; it reveals no item and nothing finer than a second",
    },
  ],
  listScopes: [seq],
  explain: [],
  explainAbsent: [],
  promote: [seq],
  approvals: [],
  approvalsBatch: [seq],
  approve: [seq],
  refuse: [seq],
  answerAsk: [seq],
  procedures: [],
  checkProcedure: [],
  admitProcedure: [seq],
  changeGrants: [seq],
  consent: [seq, declaredSeq],
  declareConsent: [seq, declaredSeq],
  withdrawConsent: [seq, declaredSeq],
  seeConsent: [seq, declaredSeq],
  withhold: [seq, setSeq],
  releaseWithhold: [seq, setSeq],
  pause: [seq, setSeq],
  resume: [seq, setSeq],
  withholds: [seq, setSeq],
  whoCanReadItem: [],
  whoCanRead: [],
  retain: [seq],
  events: [seq, seqAddressed("events")],
  eventAttestations: [seq, seqAddressed("attestations")],
  scopeDiff: [seq, seqAddressed("**")],
  export: [
    seq,
    {
      field: "rows[].portability_reason",
      under: "redacted",
      pattern: " at seq \\d+",
      reason: `the class's reason names the seq of the event that says so (" at seq N"): ${SEQ}; the option takes that clause out of the words and keeps the rest`,
    },
  ],
  exportSubject: [
    seq,
    {
      field: "bundle.rows[].portability_reason",
      under: "redacted",
      pattern: " at seq \\d+",
      reason: `the class's reason names the seq of the event that says so (" at seq N"): ${SEQ}; the option takes that clause out of the words and keeps the rest`,
    },
  ],
  erase: [seq],
  auditExport: [
    seq,
    {
      field: "statement.subject[].digest",
      under: "removed",
      reason:
        "the statement's subject digest is the chain head's link, a hash over every event of the log, so it changes with each event anyone appends; the option leaves the subject's name (the log's id) and removes its digest, so a statement served under it is not verifiable against the log: the operator takes that one on the machine (engram audit export)",
    },
    {
      field: "statement.predicate.log.head",
      under: "removed",
      reason:
        "the chain head's size, hash and seq count and hash every event of the log, the asker's or not",
    },
    {
      field: "statement.predicate.log.checkpoint",
      under: "removed",
      reason:
        "the latest checkpoint's size and root count and hash the log as it stood when the operator signed it, every event included",
    },
    {
      field: "statement.predicate.log.head_signed",
      under: "removed",
      reason:
        "whether a signed checkpoint is at the head says whether anyone appended an event since the operator signed",
    },
    {
      field: "statement.predicate.events.first_seq",
      under: "removed",
      reason: `the first counted event's seq: ${SEQ}`,
    },
    {
      field: "statement.predicate.events.last_seq",
      under: "removed",
      reason: `the last counted event's seq: ${SEQ}`,
    },
  ],
  policy: [],
  policyTest: [],
  policyDiff: [],
  lint: [seq],
  findings: [seq],
  resolveFinding: [seq],
  sources: [],
  lineage: [seq],
  conflicts: [seq],
  resolveConflict: [seq],
  simulate: [],
  distill: [],
  supersede: [seq],
  twinProfile: [seq],
  twinAsk: [seq],
  twinAnswerEvidence: [],
  twinAnswer: [seq],
  twinHoldMarks: [setSeq],
  twinHoldMark: [seq, setSeq],
  twinHoldUnmark: [seq, setSeq],
  twinHeld: [],
  twinHeldRelease: [seq],
  twinHeldEdit: [seq],
  twinDelivered: [],
  twinDisclosures: [],
  twinAskPerson: [seq],
  twinAsks: [],
  twinInterview: [seq],
  twinInterviewAnswer: [seq],
  twinFact: [seq],
  twinGrantFacet: [seq],
  twinConfirm: [seq],
  twinConfirmCheck: [],
  twinVoice: [],
  twinVoiceWrite: [seq],
  twinVoiceLock: [seq],
  twinVoiceSeen: [seq],
  twinVoicePrompt: [],
  twinVoiceLabel: [seq],
  twinVoiceLabelHidden: [seq],
  actsPlan: [
    {
      field: "plan",
      under: "kept",
      reason:
        "a plan of the asker's own row (a pause, a withhold, an opt-out, a review mark) names the seq of the event that set it (card TW62's plan words); a delegated act must name the plan word for word, so the server cannot rewrite it without moving that decision; core's plan words could drop the seq, since the row's id already names it (a follow-up of card GV31)",
    },
  ],
  notices: [seq],
  seeNotice: [seq],
  importAsPerson: [seq],
  recordKey: [seq],
  bypass: [seq],
  viewer: [],
  health: [],
};

/** The declared list flattened, in route order. */
export const DISCLOSURES: readonly Disclosure[] = Object.entries(DISCLOSURE).flatMap(
  ([route, fields]) => fields.map((f) => ({ route, ...f })),
);

/** The routes of `ids` with no entry, and the entries naming no route of `ids`. */
export function disclosureCoverage(ids: readonly string[]) {
  const known = new Set(ids);
  return {
    missing: ids.filter((id) => !Object.hasOwn(DISCLOSURE, id)),
    stale: Object.keys(DISCLOSURE).filter((id) => !known.has(id)),
  };
}

/** Whether `pattern` covers the field at `path` (the field itself or one under it). */
export function covers(pattern: string, path: string): boolean {
  const p = pattern.split(".");
  const q = path.split(".");
  const match = (i: number, j: number): boolean => {
    if (i === p.length) return true;
    if (j === q.length) return false;
    if (p[i] === "**") return match(i + 1, j) || match(i, j + 1);
    return (p[i] === "*" || p[i] === q[j]) && match(i + 1, j + 1);
  };
  return match(0, 0);
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** `value` with the field at `pattern` removed wherever it occurs; a new value, the old one untouched. */
export function withoutField(value: unknown, pattern: string): unknown {
  return mapField(value, pattern, () => undefined);
}

/**
 * `value` with `change` applied to the field at `pattern` wherever it occurs
 * (undefined removes it); a new value, the old one untouched.
 */
export function mapField(
  value: unknown,
  pattern: string,
  change: (field: unknown) => unknown,
): unknown {
  const walk = (v: unknown, segs: readonly string[]): unknown => {
    if (segs.length === 0) return change(v);
    const [head, ...rest] = segs as [string, ...string[]];
    if (head === "**") {
      // Here, or any depth below.
      const here = walk(v, rest);
      if (Array.isArray(here)) return here.map((x) => walk(x, segs));
      if (isObject(here))
        return Object.fromEntries(Object.entries(here).map(([k, x]) => [k, walk(x, segs)]));
      return here;
    }
    if (!isObject(v)) return v;
    const array = head.endsWith("[]");
    const key = array ? head.slice(0, -2) : head;
    const keys = key === "*" ? Object.keys(v) : Object.hasOwn(v, key) ? [key] : [];
    const out: Record<string, unknown> = { ...v };
    for (const k of keys) {
      const x = v[k];
      const next =
        array && Array.isArray(x)
          ? x.map((e) => walk(e, rest))
          : rest.length === 0
            ? change(x)
            : walk(x, rest);
      if (next === undefined) delete out[k];
      else out[k] = next;
    }
    return out;
  };
  return walk(value, pattern.split("."));
}

/**
 * A route's answer as the option `responses.noninterference` gives it: every
 * field its entries mark `removed` taken out, and every `redacted` text with
 * its pattern taken out of it. An entry limited by `when` names a request
 * kind, never a field the option changes.
 */
export function noninterferent(route: string, answer: unknown): unknown {
  let out = answer;
  for (const f of DISCLOSURE[route] ?? []) {
    if (f.when !== undefined) continue;
    if (f.under === "removed") out = withoutField(out, f.field);
    else if (f.under === "nulled") out = mapField(out, f.field, () => null);
    else if (f.under === "redacted" && f.pattern !== undefined) {
      const re = new RegExp(f.pattern, "g");
      out = mapField(out, f.field, (text) =>
        typeof text === "string" ? text.replace(re, "") : text,
      );
    }
  }
  return out;
}

/**
 * The request fields that name a position of the log, by route: what a
 * `seq-addressed` request is (an `after` or `seqs` filter, a diff point
 * given as a seq).
 */
const SEQ_ADDRESSED: Readonly<
  Record<string, (body: Record<string, unknown>) => string | undefined>
> = {
  events: (b) => (b.after !== undefined ? "after" : undefined),
  eventAttestations: (b) =>
    b.after !== undefined ? "after" : b.seqs !== undefined ? "seqs" : undefined,
  scopeDiff: (b) =>
    [b.from, b.to].some((p) => typeof p === "object" && p !== null && "seq" in p)
      ? "a diff point given as a seq"
      : undefined,
};

/** The kind of `body`'s request on `route`: whether it names a position of the log. */
export function requestKind(route: string, body: unknown): When | undefined {
  const named =
    typeof body === "object" && body !== null
      ? SEQ_ADDRESSED[route]?.(body as Record<string, unknown>)
      : undefined;
  return named === undefined ? undefined : "seq-addressed";
}

/**
 * Why the option refuses `body` on `route`, or undefined: a request naming a
 * position of the log, which the option gives no asker, is refused (400)
 * before the route runs, so it answers alike whatever others appended.
 */
export function noninterferenceRefusal(route: string, body: unknown): string | undefined {
  if (requestKind(route, body) !== "seq-addressed") return undefined;
  if (!(DISCLOSURE[route] ?? []).some((f) => f.under === "refused" && f.when === "seq-addressed"))
    return undefined;
  const what = SEQ_ADDRESSED[route]?.(body as Record<string, unknown>) ?? "a seq";
  return `this server answers under responses.noninterference (engram serve --noninterference), which gives no asker a position of the log, so a request naming one (${what}) is refused; ask without it`;
}

const UNDER_TEXT: Record<Under, string> = {
  removed: "removed under --noninterference",
  redacted: "redacted under --noninterference",
  nulled: "answered null under --noninterference",
  kept: "kept",
  refused: "refused under --noninterference",
};

/** The list as `engram doctor --disclosure` prints it: one line per entry, and a line per route with none. */
export function disclosureLines(): string[] {
  return Object.entries(DISCLOSURE).flatMap(([route, fields]) =>
    fields.length === 0
      ? [`${route}: nothing declared; answers alike whatever the asker may not read`]
      : fields.map(
          (f) =>
            `${route} ${f.field}${f.when === undefined ? "" : ` (${f.when})`}: ${UNDER_TEXT[f.under]}; ${f.reason}`,
        ),
  );
}
