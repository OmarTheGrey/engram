// Declared consent opt-outs on the plane (card TW40, ADR 0052's amendment of
// 2026-12-05). A person declares an opt-out of ADR 0052's shape (a topic, a
// provenance source, a window, carve-outs) for their own person scope, lists
// what is not being recorded, and withdraws one, without editing a policy
// file. The pure rules are policy/consent.ts's (evaluateDeclaration,
// evaluateWithdrawal, and the gate's coveringDeclared); this file checks the
// call, keeps the side table and records each change.
//
// The table. `consent_opt_outs` (migration 9) holds one row per declared
// opt-out: its fields, who declared it, when, and the seq of the declaring
// event. A withdrawal deletes the row; the person's offboarding deletes
// every row naming them (side-tables.ts, swept in the transaction that
// appends the deletion report). The topic and carve-outs live only here.
//
// The events. Each declaration and withdrawal, allowed or refused, is one
// `gate` event that names no item (AGENTS.md rule 3), appended with the row's
// change in one transaction in one slot of the write queue. An allowed one,
// and a refusal of the person themself, names the person scope as both
// source and target, so visible.ts shows it to that scope's members and no
// one else; a refusal of anyone else names no scope and is shown only to its
// maker. Its reason names the opt-out by id and shape (policy/consent.ts
// declaredText), never the topic's words.
//
// The gate (declaredLookup). Plane.write and the promotion gate give the
// evaluator a lookup of a scope's declared rows, read only when the write
// records content into a person scope (coveringDeclared) and only after the
// scope's marks (commit.ts scopeMarks: the events naming the scope and no
// item) show a declaration ever made there. A write's erasure check reads
// the same marks in the same decision (memoMarks), so a write into a scope
// that never held a declaration runs no statement it did not run before;
// the table is read only where a declaration was once made. The person
// scopes whose rows a decision read are its basis's `consent`, and a
// declaration there after the decision's head makes it stale at commit
// (commit.ts staleness), so a write decided on another handle just before a
// declaration does not land after it.
import { type Actor, checkCall, InvalidCallError } from "../actor.ts";
import { consentAad, openField, sealField } from "../crypto/sealed.ts";
import type { Db } from "../db/db.ts";
import { appendEvent } from "../events.ts";
import type { PlaneDeps } from "../plane.ts";
import {
  beyondAgentBound,
  CONSENT_DECLARE_ID,
  type DeclaredLookup,
  type DeclaredOptOut,
  declarationProblems,
  declaredText,
  evaluateDeclaration,
  evaluateSeen,
  evaluateWithdrawal,
  inWindow,
  type OptOut,
} from "../policy/consent.ts";
import { readableScope } from "../policy/evaluate.ts";
import {
  type Asked,
  clause,
  type Delegation,
  delegationProblem,
  endWords,
  plans,
} from "../policy/person-acts.ts";
import { Id, type MemoryEvent, OptOut as OptOutSchema, UNLABELLED_VERSION } from "../schema.ts";
import { addSeconds, compareTimestamps } from "../time.ts";
import { type EventAttestation, eventAttestations } from "./attestations.ts";
import { ERASING_ID, erasingReason, erasureOpen, type MarksOf } from "./commit.ts";
import { inWriteQueue } from "./queue.ts";

/**
 * The clause an agent's withdrawal or seen mark ends with (card TW62): the
 * plan it was made on; empty for the person's own act, byte for byte as before.
 */
const agentClause = (person: string, d: Delegation): string =>
  d.delegated === true && d.plan !== undefined ? clause(person, d.plan, d.asked) : "";

/** The side table's name (migration 9). */
export const CONSENT_TABLE = "consent_opt_outs";

/** What a declaration or a withdrawal did. */
export interface ConsentChange {
  decision: "allow" | "deny";
  /**
   * On a declaration's allow, the opt-out as declared; on a withdrawal's
   * allow, the opt-out withdrawn; null on a deny.
   */
  opt_out: DeclaredOptOut | null;
  /** The change's one `gate` event. */
  event: MemoryEvent;
}

/** One of the policy's own opt-outs of a scope, as a list shows it. */
export interface PolicyOptOut {
  /** Its index in the policy's consent.opt_outs, as a refusal names it. */
  index: number;
  opt_out: OptOut;
  /** Its window holds the list's time. */
  active: boolean;
}

/** What is not being recorded in a person scope (Plane.consent). */
export interface ConsentList {
  /** False when the actor may not read the scope as a member; then both lists are empty. */
  answered: boolean;
  reason: string;
  scope: string;
  /** The policy whose opt-outs are listed, `<id> v<version>`. */
  policy: string;
  /**
   * The opt-outs the person declared, in the order declared, each with
   * whether its window holds now, whose act its declaration was (its event's
   * attestation as the viewer is shown it, card TW4; null when it carries
   * none), and whether it is a notice: an agent's declaration of every write
   * or of a whole source, not yet seen by the person and not yet ended (card
   * TW40's review, F6).
   */
  declared: ListedOptOut[];
  /** How many declared opt-outs are notices the person has not seen. */
  notices: number;
  /** The policy document's own opt-outs of this scope, which no command changes. */
  policy_opt_outs: PolicyOptOut[];
}

/** A declared opt-out as a list shows it. */
export type ListedOptOut = DeclaredOptOut & {
  active: boolean;
  attestation: EventAttestation | null;
  notice: boolean;
};

/** How a surface asks for a declaration beyond its fields (card TW40's review, F6 and F8). */
export interface DeclareOptions {
  /**
   * Incognito for this many seconds from the plane's own time: the window
   * [at, at + seconds), computed here, never from the caller's clock. The
   * opt-out then names no since or until of its own.
   */
  forSeconds?: number;
  /**
   * The surface made the call for an agent under delegated authority (a
   * delegate key, or the MCP server's authority actor): the declaration
   * must end within AGENT_DECLARATION_DAYS and is marked as the agent's.
   */
  delegated?: boolean;
  /** An agent's declaration beyond its bound names its plan (card TW62). */
  plan?: string;
  /** The client asked the person and the person accepted (card TW62). */
  asked?: Asked;
}

/** The longest Incognito a declaration takes, in seconds: ten years. */
const LONGEST_FOR = 10 * 365 * 86_400;

/** Whether `db` holds migration 9's table; a present table is cached per handle. */
const hasTable = new WeakMap<Db, boolean>();

export function consentTable(db: Db): boolean {
  if (hasTable.get(db)) return true;
  const sql =
    db.dialect === "postgres"
      ? `SELECT count(*)::int AS n FROM pg_tables WHERE schemaname = current_schema() AND tablename = '${CONSENT_TABLE}'`
      : `SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name = '${CONSENT_TABLE}'`;
  const present = Number(db.prepare(sql).get()?.n) > 0;
  if (present) hasTable.set(db, true);
  return present;
}

const COLUMNS =
  "id, scope, topic, source, window_since, window_until, except_topics, declared_by, declared_at, declared_seq, agent, seen_at";

const text = (v: unknown): string | undefined =>
  v === null || v === undefined ? undefined : String(v);

/**
 * A row as the plane reads it: ADR 0052's fields with their own names,
 * absent fields left out, the topic and carve-outs opened where they were
 * sealed (crypto/sealed.ts sealField). A field that no longer opens (its key
 * shredded) reads as a topic of no word, which covers nothing.
 */
function rowOf(db: Db, r: Readonly<Record<string, unknown>>): DeclaredOptOut {
  const id = String(r.id);
  const scope = String(r.scope);
  const opened = (v: string | undefined, field: string) =>
    v === undefined ? undefined : (openField(db, scope, v, consentAad(scope, id, field)) ?? "");
  const topic = opened(text(r.topic), "topic");
  const source = text(r.source);
  const since = text(r.window_since);
  const until = text(r.window_until);
  const except = opened(text(r.except_topics), "except_topics");
  const seen = text(r.seen_at);
  return {
    id: String(r.id),
    scope: String(r.scope),
    ...(topic === undefined ? {} : { topic }),
    ...(source === undefined ? {} : { source: source as NonNullable<OptOut["source"]> }),
    ...(since === undefined ? {} : { since }),
    ...(until === undefined ? {} : { until }),
    ...(except === undefined || except === ""
      ? {}
      : { except_topics: JSON.parse(except) as string[] }),
    declared_by: String(r.declared_by),
    declared_at: String(r.declared_at),
    declared_seq: Number(r.declared_seq),
    agent: Number(r.agent) === 1,
    ...(seen === undefined ? {} : { seen_at: seen }),
  } as DeclaredOptOut;
}

/** The declared opt-outs of `scope`, in the order declared; none without the table. */
export function declaredRows(db: Db, scope: string): DeclaredOptOut[] {
  if (!consentTable(db)) return [];
  return db
    .prepare(`SELECT ${COLUMNS} FROM ${CONSENT_TABLE} WHERE scope = ? ORDER BY declared_seq`)
    .all(scope)
    .map((r) => rowOf(db, r));
}

/** The declared opt-out under `id`, or undefined. */
export function declaredRowById(db: Db, id: string): DeclaredOptOut | undefined {
  if (!consentTable(db)) return undefined;
  const r = db.prepare(`SELECT ${COLUMNS} FROM ${CONSENT_TABLE} WHERE id = ?`).get(id);
  return r === undefined ? undefined : rowOf(db, r);
}

/**
 * Deletes every declared opt-out naming `person`: of their scope, or
 * declared by them. Returns the rows deleted. The offboarding's sweep of the
 * person-keyed side tables calls it (side-tables.ts).
 */
export function sweepDeclared(db: Db, person: string): number {
  // One statement, no look at the catalogue: every log a plane opens is
  // migrated (migrate.ts), so the table is there.
  return Number(
    db
      .prepare(`DELETE FROM ${CONSENT_TABLE} WHERE scope = ? OR declared_by = ?`)
      .run(person, person).changes,
  );
}

/** The person scopes a decision read declared rows of, and the lookup it gave the gate. */
export interface DeclaredReading {
  lookup: DeclaredLookup;
  /** The scopes the lookup was asked about, for the decision's basis (commit.ts Basis.consent). */
  consulted: ReadonlySet<string>;
}

/**
 * The gate's lookup of declared opt-outs for one decision. A scope's rows
 * are read only when its marks (read through `marksOf`, which the decision's
 * erasure check shares) hold a declaration: a scope that never held one
 * answers none without touching the table.
 */
export function declaredLookup(db: Db, marksOf: MarksOf): DeclaredReading {
  const consulted = new Set<string>();
  const rows = new Map<string, readonly DeclaredOptOut[]>();
  return {
    consulted,
    lookup: (scope) => {
      consulted.add(scope);
      let found = rows.get(scope);
      if (found === undefined) {
        found = marksOf(scope).some((e) => e.policy_id === CONSENT_DECLARE_ID)
          ? declaredRows(db, scope)
          : [];
        rows.set(scope, found);
      }
      return found;
    },
  };
}

/** The declaration, checked: ADR 0052's opt-out shape, a person scope, and the limits of a declared one. */
function checkOptOut(input: unknown, method: string): OptOut {
  const parsed = OptOutSchema.safeParse(input);
  if (!parsed.success)
    throw new InvalidCallError(
      `Plane.${method}: the opt-out fails its shape: ${parsed.error.issues.map((i) => `${i.path.join(".") || "opt-out"}: ${i.message}`).join("; ")}`,
    );
  const problems = declarationProblems(parsed.data);
  if (problems.length > 0) throw new InvalidCallError(`Plane.${method}: ${problems.join("; ")}`);
  return parsed.data;
}

const eventBase = (actor: Actor, at: string, scope: string | null) => ({
  ts: at,
  op: "gate" as const,
  item_id: null,
  actor: actor.id,
  scope_from: scope,
  scope_to: scope,
  schema_version: UNLABELLED_VERSION as typeof UNLABELLED_VERSION,
});

/**
 * The opt-out with its Incognito window made from the plane's own time when
 * the call asks for one (F8), and checked not to have ended already: a
 * window whose end is at or before `at` would cover no write from now.
 */
function withWindow(optOut: OptOut, at: string, forSeconds: number | undefined): OptOut {
  let out = optOut;
  if (forSeconds !== undefined) {
    if (!Number.isSafeInteger(forSeconds) || forSeconds < 60 || forSeconds > LONGEST_FOR)
      throw new InvalidCallError(
        `Plane.declareConsent: an Incognito length must be a whole number of seconds from 60 to ${LONGEST_FOR}`,
      );
    if (optOut.since !== undefined || optOut.until !== undefined)
      throw new InvalidCallError(
        "Plane.declareConsent: an Incognito length makes the window from now; give it, or since and until, not both",
      );
    out = { ...optOut, since: at, until: addSeconds(at, forSeconds) ?? undefined } as OptOut;
  }
  if (out.until !== undefined && compareTimestamps(out.until, at) <= 0)
    throw new InvalidCallError(
      `Plane.declareConsent: the window ended at ${out.until}, not after now (${at}), so it would cover no write`,
    );
  return out;
}

/**
 * Plane.declareConsent: the owner of a person scope, acting as user,
 * declares an opt-out for it. One event either way; on allow, the row.
 */
export async function declareConsent(
  deps: PlaneDeps,
  actor: Actor,
  input: OptOut,
  at: string,
  options: DeclareOptions = {},
): Promise<ConsentChange> {
  checkCall(actor, at, "declareConsent");
  const problem = delegationProblem("Plane.declareConsent", options);
  if (problem !== null) throw new InvalidCallError(problem);
  const requested = checkOptOut(input, "declareConsent");
  const optOut = withWindow(requested, at, options.forSeconds);
  // Card TW62: an agent's declaration beyond its bound is a person act, on a
  // plan worded from the request as asked, not from the window made here.
  const beyond = options.delegated === true && beyondAgentBound(optOut, at);
  const plan = beyond
    ? plans.declare(
        optOut.scope,
        declaredText(requested),
        endWords(requested.until, options.forSeconds),
      )
    : undefined;
  const { db, newId } = deps;
  return inWriteQueue(db, () =>
    db.transaction((): ConsentChange => {
      const d = evaluateDeclaration(actor, optOut, declaredRows(db, optOut.scope), {
        delegated: options.delegated === true,
        at,
        ...(options.plan === undefined ? {} : { plan: options.plan }),
        ...(plan === undefined ? {} : { beyond: plan }),
      });
      if (d.decision === "allow" && erasureOpen(db, optOut.scope)) {
        const event = appendEvent(db, {
          ...eventBase(actor, at, optOut.scope),
          id: newId(),
          decision: "deny",
          reason: erasingReason(optOut.scope),
          policy_id: ERASING_ID,
        });
        return { decision: "deny", opt_out: null, event };
      }
      if (d.decision === "deny") {
        const event = appendEvent(db, {
          ...eventBase(actor, at, d.scope),
          id: newId(),
          decision: "deny",
          reason: d.reason ?? d.policy_id,
          policy_id: d.policy_id,
        });
        return { decision: "deny", opt_out: null, event };
      }
      const optOutId = newId();
      const shape = declaredText(optOut);
      const event = appendEvent(db, {
        ...eventBase(actor, at, optOut.scope),
        id: newId(),
        decision: "allow",
        reason: `declared opt-out ${optOutId} of ${optOut.scope} (${shape}): from now no write records content it covers in ${optOut.scope}, nor makes such content live again, until it is withdrawn or its window ends (ADR 0052's amendment)${beyond && options.plan !== undefined ? clause(optOut.scope, options.plan, options.asked) : ""}`,
        policy_id: d.policy_id,
      });
      const row: DeclaredOptOut = {
        ...optOut,
        id: optOutId,
        declared_by: actor.id,
        declared_at: at,
        declared_seq: event.seq,
        agent: options.delegated === true,
      };
      // The person's words are sealed under their data key where the
      // policy shreds (card TW40's review, F4).
      const sealed = (v: string, field: string) =>
        sealField(db, row.scope, at, v, consentAad(row.scope, row.id, field));
      db.prepare(
        `INSERT INTO ${CONSENT_TABLE} (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        row.id,
        row.scope,
        row.topic === undefined ? null : sealed(row.topic, "topic"),
        row.source ?? null,
        row.since ?? null,
        row.until ?? null,
        row.except_topics === undefined
          ? null
          : sealed(JSON.stringify(row.except_topics), "except_topics"),
        row.declared_by,
        row.declared_at,
        row.declared_seq,
        row.agent ? 1 : 0,
        null,
      );
      return { decision: "allow", opt_out: row, event };
    }),
  );
}

/**
 * Plane.withdrawConsent: the person, acting as user, withdraws an opt-out
 * they declared, or an agent under their delegated authority does on a plan
 * (card TW62). One event either way; on allow, the row is deleted.
 */
export async function withdrawConsent(
  deps: PlaneDeps,
  actor: Actor,
  optOutId: string,
  at: string,
  delegation: Delegation = {},
): Promise<ConsentChange> {
  checkCall(actor, at, "withdrawConsent");
  if (!Id.safeParse(optOutId).success)
    throw new InvalidCallError(
      `Plane.withdrawConsent: ${JSON.stringify(optOutId)} is not an opt-out id`,
    );
  const problem = delegationProblem("Plane.withdrawConsent", delegation);
  if (problem !== null) throw new InvalidCallError(problem);
  const { db, newId } = deps;
  return inWriteQueue(db, () =>
    db.transaction((): ConsentChange => {
      const row = declaredRowById(db, optOutId);
      const d = evaluateWithdrawal(actor, optOutId, row, {
        ...delegation,
        planSeqs: deps.planSeqs !== false,
      });
      if (d.decision === "deny" || row === undefined) {
        const event = appendEvent(db, {
          ...eventBase(actor, at, d.scope),
          id: newId(),
          decision: "deny",
          reason: d.reason ?? d.policy_id,
          policy_id: d.policy_id,
        });
        return { decision: "deny", opt_out: null, event };
      }
      // While an offboarding erases the scope nothing in it changes; its
      // report deletes the row anyway (side-tables.ts).
      if (erasureOpen(db, row.scope)) {
        const event = appendEvent(db, {
          ...eventBase(actor, at, row.scope),
          id: newId(),
          decision: "deny",
          reason: erasingReason(row.scope),
          policy_id: ERASING_ID,
        });
        return { decision: "deny", opt_out: null, event };
      }
      const event = appendEvent(db, {
        ...eventBase(actor, at, row.scope),
        id: newId(),
        decision: "allow",
        reason: `withdrew declared opt-out ${row.id} of ${row.scope} (${declaredText(row)}), declared by ${row.declared_by} at ${row.declared_at}: writes it covered are judged as before it was declared${agentClause(row.scope, delegation)}`,
        policy_id: d.policy_id,
      });
      db.prepare(`DELETE FROM ${CONSENT_TABLE} WHERE id = ?`).run(row.id);
      return { decision: "allow", opt_out: row, event };
    }),
  );
}

/**
 * Plane.seeConsent (card TW40's review, F6): the person, acting as user,
 * marks that they saw a declaration of their scope, which the list then no
 * longer shows as a notice; since card TW62 an agent under their delegated
 * authority may too, on a plan. One event either way.
 */
export async function seeConsent(
  deps: PlaneDeps,
  actor: Actor,
  optOutId: string,
  at: string,
  delegation: Delegation = {},
): Promise<ConsentChange> {
  checkCall(actor, at, "seeConsent");
  if (!Id.safeParse(optOutId).success)
    throw new InvalidCallError(
      `Plane.seeConsent: ${JSON.stringify(optOutId)} is not an opt-out id`,
    );
  const problem = delegationProblem("Plane.seeConsent", delegation);
  if (problem !== null) throw new InvalidCallError(problem);
  const { db, newId } = deps;
  return inWriteQueue(db, () =>
    db.transaction((): ConsentChange => {
      const row = declaredRowById(db, optOutId);
      const d = evaluateSeen(actor, optOutId, row, {
        ...delegation,
        planSeqs: deps.planSeqs !== false,
      });
      if (d.decision === "deny" || row === undefined) {
        const event = appendEvent(db, {
          ...eventBase(actor, at, d.scope),
          id: newId(),
          decision: "deny",
          reason: d.reason ?? d.policy_id,
          policy_id: d.policy_id,
        });
        return { decision: "deny", opt_out: null, event };
      }
      const event = appendEvent(db, {
        ...eventBase(actor, at, row.scope),
        id: newId(),
        decision: "allow",
        reason: `${actor.id} saw declared opt-out ${row.id} of ${row.scope} (${declaredText(row)}), declared by ${row.agent ? "an agent under its delegated authority" : row.declared_by} at ${row.declared_at}${agentClause(row.scope, delegation)}`,
        policy_id: d.policy_id,
      });
      db.prepare(`UPDATE ${CONSENT_TABLE} SET seen_at = ? WHERE id = ?`).run(at, row.id);
      return { decision: "allow", opt_out: { ...row, seen_at: at }, event };
    }),
  );
}

/**
 * Plane.consent: what is not being recorded in a person scope, for a member
 * who may read it (the person, and the person's agent acting as model): the
 * opt-outs declared there and the policy's own, each with whether its
 * window holds at `at`. Anyone else is answered with nothing, alike for a
 * scope that holds opt-outs and one that holds none. Decides nothing and
 * appends no event.
 */
export function listConsent(deps: PlaneDeps, actor: Actor, scope: string, at: string): ConsentList {
  checkCall(actor, at, "consent");
  const { db, policy } = deps;
  const label = `${policy.id} v${policy.version}`;
  if (!scope.startsWith("person:") || !readableScope(policy, actor, scope))
    return {
      answered: false,
      reason: `${actor.id} may not read ${scope} as a member, so its opt-outs are not shown`,
      scope,
      policy: label,
      declared: [],
      notices: 0,
      policy_opt_outs: [],
    };
  const rows = declaredRows(db, scope);
  // Whose act each declaration was, as the viewer is shown it (card TW4).
  const shown = new Map(
    rows.length === 0
      ? []
      : eventAttestations(deps, actor, at, { seqs: rows.map((o) => o.declared_seq) }).map((a) => [
          a.seq,
          a,
        ]),
  );
  const declared: ListedOptOut[] = rows.map((o) => ({
    ...o,
    active: inWindow(o, at),
    attestation: shown.get(o.declared_seq) ?? null,
    // A notice while it can still hold back a write: an ended one is not.
    notice:
      o.agent &&
      o.topic === undefined &&
      o.seen_at === undefined &&
      (o.until === undefined || Date.parse(o.until) > Date.parse(at)),
  }));
  const own = (policy.consent?.opt_outs ?? [])
    .map((o, index) => ({ index, opt_out: o, active: inWindow(o, at) }))
    .filter((p) => p.opt_out.scope === scope);
  return {
    answered: true,
    reason: `${declared.length} declared opt-out${declared.length === 1 ? "" : "s"} and ${own.length} of policy ${label} hold for ${scope}; ${declared.filter((o) => o.active).length + own.filter((o) => o.active).length} of them are in their window at ${at}`,
    scope,
    policy: label,
    declared,
    notices: declared.filter((o) => o.notice).length,
    policy_opt_outs: own,
  };
}
