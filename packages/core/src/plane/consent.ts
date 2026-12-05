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
import type { Db } from "../db/db.ts";
import { appendEvent } from "../events.ts";
import type { PlaneDeps } from "../plane.ts";
import {
  CONSENT_DECLARE_ID,
  type DeclaredLookup,
  type DeclaredOptOut,
  declarationProblems,
  declaredText,
  evaluateDeclaration,
  evaluateWithdrawal,
  inWindow,
  type OptOut,
} from "../policy/consent.ts";
import { readableScope } from "../policy/evaluate.ts";
import { Id, type MemoryEvent, OptOut as OptOutSchema, SCHEMA_VERSION } from "../schema.ts";
import { ERASING_ID, erasingReason, erasureOpen, type MarksOf } from "./commit.ts";
import { inWriteQueue } from "./queue.ts";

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
  /** The opt-outs the person declared, in the order declared, each with whether its window holds now. */
  declared: (DeclaredOptOut & { active: boolean })[];
  /** The policy document's own opt-outs of this scope, which no command changes. */
  policy_opt_outs: PolicyOptOut[];
}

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
  "id, scope, topic, source, window_since, window_until, except_topics, declared_by, declared_at, declared_seq";

const text = (v: unknown): string | undefined =>
  v === null || v === undefined ? undefined : String(v);

/** A row as the plane reads it: ADR 0052's fields with their own names, absent fields left out. */
function rowOf(r: Readonly<Record<string, unknown>>): DeclaredOptOut {
  const topic = text(r.topic);
  const source = text(r.source);
  const since = text(r.window_since);
  const until = text(r.window_until);
  const except = text(r.except_topics);
  return {
    id: String(r.id),
    scope: String(r.scope),
    ...(topic === undefined ? {} : { topic }),
    ...(source === undefined ? {} : { source: source as NonNullable<OptOut["source"]> }),
    ...(since === undefined ? {} : { since }),
    ...(until === undefined ? {} : { until }),
    ...(except === undefined ? {} : { except_topics: JSON.parse(except) as string[] }),
    declared_by: String(r.declared_by),
    declared_at: String(r.declared_at),
    declared_seq: Number(r.declared_seq),
  } as DeclaredOptOut;
}

/** The declared opt-outs of `scope`, in the order declared; none without the table. */
export function declaredRows(db: Db, scope: string): DeclaredOptOut[] {
  if (!consentTable(db)) return [];
  return db
    .prepare(`SELECT ${COLUMNS} FROM ${CONSENT_TABLE} WHERE scope = ? ORDER BY declared_seq`)
    .all(scope)
    .map(rowOf);
}

function rowById(db: Db, id: string): DeclaredOptOut | undefined {
  if (!consentTable(db)) return undefined;
  const r = db.prepare(`SELECT ${COLUMNS} FROM ${CONSENT_TABLE} WHERE id = ?`).get(id);
  return r === undefined ? undefined : rowOf(r);
}

/**
 * Deletes every declared opt-out naming `person`: of their scope, or
 * declared by them. Returns the rows deleted. The offboarding's sweep of the
 * person-keyed side tables calls it (side-tables.ts).
 */
export function sweepDeclared(db: Db, person: string): number {
  if (!consentTable(db)) return 0;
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
  schema_version: SCHEMA_VERSION as typeof SCHEMA_VERSION,
});

/**
 * Plane.declareConsent: the owner of a person scope, acting as user,
 * declares an opt-out for it. One event either way; on allow, the row.
 */
export async function declareConsent(
  deps: PlaneDeps,
  actor: Actor,
  input: OptOut,
  at: string,
): Promise<ConsentChange> {
  checkCall(actor, at, "declareConsent");
  const optOut = checkOptOut(input, "declareConsent");
  const { db, newId } = deps;
  return inWriteQueue(db, () =>
    db.transaction((): ConsentChange => {
      const d = evaluateDeclaration(actor, optOut, declaredRows(db, optOut.scope));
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
        reason: `declared opt-out ${optOutId} of ${optOut.scope} (${shape}): from now no write records content it covers in ${optOut.scope}, nor makes such content live again, until it is withdrawn or its window ends (ADR 0052's amendment)`,
        policy_id: d.policy_id,
      });
      const row: DeclaredOptOut = {
        ...optOut,
        id: optOutId,
        declared_by: actor.id,
        declared_at: at,
        declared_seq: event.seq,
      };
      db.prepare(
        `INSERT INTO ${CONSENT_TABLE} (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        row.id,
        row.scope,
        row.topic ?? null,
        row.source ?? null,
        row.since ?? null,
        row.until ?? null,
        row.except_topics === undefined ? null : JSON.stringify(row.except_topics),
        row.declared_by,
        row.declared_at,
        row.declared_seq,
      );
      return { decision: "allow", opt_out: row, event };
    }),
  );
}

/**
 * Plane.withdrawConsent: the person, acting as user, withdraws an opt-out
 * they declared. One event either way; on allow, the row is deleted.
 */
export async function withdrawConsent(
  deps: PlaneDeps,
  actor: Actor,
  optOutId: string,
  at: string,
): Promise<ConsentChange> {
  checkCall(actor, at, "withdrawConsent");
  if (!Id.safeParse(optOutId).success)
    throw new InvalidCallError(
      `Plane.withdrawConsent: ${JSON.stringify(optOutId)} is not an opt-out id`,
    );
  const { db, newId } = deps;
  return inWriteQueue(db, () =>
    db.transaction((): ConsentChange => {
      const row = rowById(db, optOutId);
      const d = evaluateWithdrawal(actor, optOutId, row);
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
        reason: `withdrew declared opt-out ${row.id} of ${row.scope} (${declaredText(row)}), declared by ${row.declared_by} at ${row.declared_at}: writes it covered are judged as before it was declared`,
        policy_id: d.policy_id,
      });
      db.prepare(`DELETE FROM ${CONSENT_TABLE} WHERE id = ?`).run(row.id);
      return { decision: "allow", opt_out: row, event };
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
      policy_opt_outs: [],
    };
  const declared = declaredRows(db, scope).map((o) => ({ ...o, active: inWindow(o, at) }));
  const own = (policy.consent?.opt_outs ?? [])
    .map((o, index) => ({ index, opt_out: o, active: inWindow(o, at) }))
    .filter((p) => p.opt_out.scope === scope);
  return {
    answered: true,
    reason: `${declared.length} declared opt-out${declared.length === 1 ? "" : "s"} and ${own.length} of policy ${label} hold for ${scope}; ${declared.filter((o) => o.active).length + own.filter((o) => o.active).length} of them are in their window at ${at}`,
    scope,
    policy: label,
    declared,
    policy_opt_outs: own,
  };
}
