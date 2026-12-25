// Policy test cases (card E2.20): a YAML suite of cases, each an actor, an
// item and a time with the decision and rule it expects, run against a policy
// at the decision level, each failure explained. A write case is judged by the
// plane's own write judgement (plane/write.ts judgeWrite: the provenance the
// plane sets, evaluateWrite, the import cap's second judgement), a read case by the read filter
// (evaluateRead): the two pure deciders the Plane calls, with no log, store or
// clock. What the Plane adds around them (the retired-content map, lineage,
// budgets, approval routes) is `engram simulate`'s, over a recorded workload;
// this stays at the decision level (docs/log/2026-12-01-e2-20-decision-level.md).
// A person's withholds and pauses (card TW11, ADR 0069) are not applied
// here: they are rows of a log's side table, the person's state and not the
// policy's, and a case names no log; a read case answers what the policy
// admits, as `engram simulate` replays a workload with none set.
//
// Taken as ideas (ADR 0037, mode idea; no code copied, so no row in
// docs/absorbed.md): `opa test` (Apache-2.0, open-policy-agent/opa at
// 68244323f5a4), tests as data beside the policy, run by the policy's own
// engine; Cerbos's policy tests (Apache-2.0, cerbos/cerbos at 5424d0a363ca),
// named principals and resources declared once and referenced by name from
// each case, with the expected effect per case.
//
// Pure: no I/O. The CLI reads the file; the server takes the parsed suite.
import { LineCounter, type Node, parseDocument } from "yaml";
import { z } from "zod";
import { type Actor, ActorShape, InvalidCallError } from "../actor.ts";
import { judgeWrite } from "../plane/write.ts";
import { JsonValue, MemoryItem, type Policy, Purpose, Timestamp } from "../schema.ts";
import {
  CLEARANCE_ID,
  clearanceOf,
  clearanceOn,
  clearanceText,
  cleared,
  effectiveCategory,
  effectiveLevel,
  purposeProblem,
} from "./clearance.ts";
import { refuseUnloadable } from "./diff.ts";
import { evaluateRead, reachable, SCHEMA_ID } from "./evaluate.ts";

const name = z.string().min(1);
/** Fields of a MemoryItem, any subset; merged over the defaults, then held to the schema. */
const ItemFields = z.record(z.string(), JsonValue);

/** What a case expects. Only `decision` is required; each other field is compared when given. */
export const CaseExpect = z.strictObject({
  decision: z.enum(["allow", "deny"]),
  /** A write's landing status: `active`, or `candidate` when it is held for review. */
  status: z.enum(["active", "candidate", "retired"]).optional(),
  /**
   * The rule that decided, as its event's policy_id names it. `{policy}`
   * stands for the id of the policy the case runs against, so one suite runs
   * against several policies (`{policy}/write/person`).
   */
  rule: z.string().min(1).optional(),
  /** The check that decided: evaluate.ts's WriteCheck or ReadCheck. */
  check: z.string().min(1).optional(),
});

export const WriteCase = z.strictObject({
  name,
  /** The case's time; the suite's `at` when absent. */
  at: Timestamp.optional(),
  write: z.strictObject({
    as: name,
    item: name,
    /** The projected item of the same id, for a rewrite; the written item takes its id. */
    existing: name.optional(),
    /** Fields that override the named item's for this case. */
    with: ItemFields.optional(),
  }),
  expect: CaseExpect,
});

export const ReadCase = z.strictObject({
  name,
  at: Timestamp.optional(),
  read: z.strictObject({
    as: name,
    item: name,
    with: ItemFields.optional(),
    /** The time validity windows are judged at, when not the read's own (card RV5). */
    valid_at: Timestamp.optional(),
    /** The purpose the read declares (card GV10): one of the policy's purposes.list. */
    purpose: Purpose.optional(),
  }),
  expect: CaseExpect,
});

export const PolicyCase = z.union([WriteCase, ReadCase]);

/** A suite: actors and items declared once by name, and the cases that use them. */
export const CaseSuite = z.strictObject({
  suite: name,
  description: z.string().optional(),
  /**
   * The policy the suite is written for: a preset's name or a file, relative
   * to the suite. The CLI's default for --policy in process; the suite runs
   * against whatever policy it is given.
   */
  policy: z.string().min(1).optional(),
  /** The time of every case that names none. */
  at: Timestamp.optional(),
  actors: z.record(z.string(), ActorShape.strict()),
  /** Defaults for every item, over the built-in ones (itemDefaults). */
  item: ItemFields.optional(),
  items: z.record(z.string(), ItemFields),
  cases: z.array(PolicyCase).min(1),
});

export type CaseExpect = z.infer<typeof CaseExpect>;
export type PolicyCase = z.infer<typeof PolicyCase>;
export type CaseSuite = z.infer<typeof CaseSuite>;

/** What the decider answered, in the case's terms. */
export const CaseGot = z.strictObject({
  decision: z.enum(["allow", "deny"]),
  status: z.enum(["active", "candidate", "retired"]).nullable(),
  check: z.string(),
  rule: z.string(),
  reason: z.string(),
  /**
   * Card GV10, on a read under a policy with clearance: the reader's
   * clearance by category for the read's purpose (`<category>:<level>`,
   * comma-joined, or `nothing`) and the item's effective level and category,
   * as `<clearance>; item <level> in <category>`. Absent otherwise.
   */
  clearance: z.string().optional(),
});

/** What a failed case's expectation differs from the decider's answer in. */
export const CaseMismatch = z.enum(["decision", "status", "rule", "check"]);

export const CaseResult = z.strictObject({
  name: z.string(),
  op: z.enum(["write", "read"]),
  passed: z.boolean(),
  /**
   * The fields that differ, in this order; empty when the case passed. A
   * case that differs only in its rule decided alike (review E2.20-11).
   */
  mismatches: z.array(CaseMismatch),
  expected: CaseExpect,
  got: CaseGot,
  /** Empty when the case passed; otherwise what differs first, then the decider's reason. */
  explanation: z.array(z.string()),
});

export const CaseReport = z.strictObject({
  suite: z.string(),
  /** The policy the cases ran against: <id> v<version>. */
  policy: z.string(),
  total: z.int().nonnegative(),
  passed: z.int().nonnegative(),
  failed: z.int().nonnegative(),
  results: z.array(CaseResult),
});

export type CaseGot = z.infer<typeof CaseGot>;
export type CaseMismatch = z.infer<typeof CaseMismatch>;
export type CaseResult = z.infer<typeof CaseResult>;
export type CaseReport = z.infer<typeof CaseReport>;

/** One reason a suite was refused; `line` and `col` are 1-based, 0 when the suite came as an object. */
export interface CaseProblem {
  path: (string | number)[];
  message: string;
  line: number;
  col: number;
}

export class CaseSuiteError extends Error {
  readonly source: string;
  readonly problems: CaseProblem[];
  constructor(source: string, problems: CaseProblem[]) {
    super(
      problems
        .map((p) =>
          p.line > 0
            ? `${source}:${p.line}:${p.col}: ${p.message}`
            : `${source}: ${p.path.join(".")}: ${p.message}`,
        )
        .join("\n"),
    );
    this.name = "CaseSuiteError";
    this.source = source;
    this.problems = problems;
  }
}

/** The id an item gets from its place among the suite's items: a fixed UUIDv7 shape. */
const itemId = (index: number) =>
  `00000000-0000-7000-8000-${(index + 1).toString(16).padStart(12, "0")}`;

/** The built-in fields of every item, under the suite's `item` and the item's own. */
export function itemDefaults(index: number): Record<string, z.infer<typeof JsonValue>> {
  return {
    id: itemId(index),
    class: "semantic",
    content: "a note",
    confidence: 1,
    valid_from: "2026-01-01T00:00:00Z",
    valid_to: null,
    ttl: null,
    grants: [],
    version: 1,
    lineage: [],
    status: "active",
    store_ref: null,
    schema_version: 1,
  };
}

/**
 * The cross-references the schema cannot check: every case names a declared
 * actor and item, and has a time. Empty when the suite is whole.
 */
export function suiteProblems(suite: CaseSuite): Omit<CaseProblem, "line" | "col">[] {
  const out: Omit<CaseProblem, "line" | "col">[] = [];
  suite.cases.forEach((c, i) => {
    const op = "write" in c ? "write" : "read";
    const call = "write" in c ? c.write : c.read;
    if (!Object.hasOwn(suite.actors, call.as))
      out.push({ path: ["cases", i, op, "as"], message: `no actor "${call.as}"` });
    if (!Object.hasOwn(suite.items, call.item))
      out.push({ path: ["cases", i, op, "item"], message: `no item "${call.item}"` });
    if (
      "write" in c &&
      c.write.existing !== undefined &&
      !Object.hasOwn(suite.items, c.write.existing)
    )
      out.push({
        path: ["cases", i, "write", "existing"],
        message: `no item "${c.write.existing}"`,
      });
    if (c.at === undefined && suite.at === undefined)
      out.push({
        path: ["cases", i],
        message: "no time: give the case an at, or the suite an at for every case",
      });
  });
  return out;
}

/** Parse and check one suite. `source` names it in errors. */
export function parseCaseSuite(text: string, source: string): CaseSuite {
  const lineCounter = new LineCounter();
  const doc = parseDocument(text, { lineCounter, prettyErrors: false, uniqueKeys: true });
  const at = (offset: number) => lineCounter.linePos(offset);
  const syntax = doc.errors.map((e) => ({ path: [], message: e.message, ...at(e.pos[0]) }));
  if (syntax.length > 0) throw new CaseSuiteError(source, syntax);
  const located = (path: (string | number)[], message: string): CaseProblem => {
    // The deepest node of the path that exists, so a missing field points at its parent.
    let node: unknown;
    for (let n = path.length; n >= 0 && node === undefined; n--) {
      const got = doc.getIn(path.slice(0, n), true);
      if (got !== undefined && got !== null && typeof got === "object") node = got;
    }
    const offset = (node as Node | undefined)?.range?.[0] ?? 0;
    return { path, message, ...at(offset) };
  };
  const parsed = CaseSuite.safeParse(doc.toJS());
  if (!parsed.success)
    throw new CaseSuiteError(
      source,
      parsed.error.issues.map((i) =>
        located(
          i.path.filter((s): s is string | number => typeof s !== "symbol"),
          i.message,
        ),
      ),
    );
  const problems = suiteProblems(parsed.data);
  if (problems.length > 0)
    throw new CaseSuiteError(
      source,
      problems.map((p) => located(p.path, p.message)),
    );
  return parsed.data;
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** `over` on `base`, one level deep for object fields (provenance), so `provenance: {kind: model}` keeps the rest. */
function merge(
  base: Record<string, unknown>,
  over: Record<string, unknown> | undefined,
): Record<string, unknown> {
  if (over === undefined) return base;
  const out = { ...base };
  for (const [k, v] of Object.entries(over))
    out[k] = isObject(v) && isObject(out[k]) ? { ...(out[k] as object), ...v } : v;
  return out;
}

/** The named item as the case writes or reads it, unvalidated. */
function buildItem(
  suite: CaseSuite,
  itemName: string,
  over: Record<string, unknown> | undefined,
): Record<string, unknown> {
  const index = Object.keys(suite.items).indexOf(itemName);
  let item = merge(itemDefaults(index), suite.item);
  item = merge(item, suite.items[itemName]);
  item = merge(item, over);
  // Card GV10: an item stating a label is a schema version 2 record, unless
  // the suite names its version itself.
  const named = [suite.item, suite.items[itemName], over].some(
    (o) => o !== undefined && Object.hasOwn(o, "schema_version"),
  );
  if (!named && (item.sensitivity !== undefined || item.category !== undefined))
    item = { ...item, schema_version: 2 };
  // An item whose owner no level sets is owned by a fixed principal.
  const owner = (item.owner as string | undefined) ?? "person:owner";
  const provenance = {
    kind: "user",
    ref: `case:${itemName}`,
    hash: `sha256:${"0".repeat(64)}`,
    actor: owner,
    ...(isObject(item.provenance) ? item.provenance : {}),
  };
  return { ...item, owner, provenance };
}

const parseItem = (raw: Record<string, unknown>) => MemoryItem.safeParse(raw);
const issues = (e: z.ZodError) =>
  e.issues.map((i) => `${i.path.join(".") || "item"}: ${i.message}`).join("; ");

/** The placeholder a rule may hold for the id of the policy the case runs against. */
export const POLICY_PLACEHOLDER = "{policy}";

/** An expected rule with `{policy}` read as the policy's id. */
export const expectedRule = (rule: string, policy: Pick<Policy, "id">) =>
  rule.split(POLICY_PLACEHOLDER).join(policy.id);

/** The case's verdict: what differs between expected and got, first, in the case's words. */
function differences(
  expected: CaseExpect,
  got: CaseGot,
  policy: Pick<Policy, "id">,
): [CaseMismatch, string][] {
  const out: [CaseMismatch, string][] = [];
  if (expected.decision !== got.decision)
    out.push(["decision", `expected ${expected.decision}, got ${got.decision}`]);
  if (expected.status !== undefined && expected.status !== got.status)
    out.push([
      "status",
      `expected status ${expected.status}, got ${got.status ?? "none (denied)"}`,
    ]);
  const rule = expected.rule === undefined ? undefined : expectedRule(expected.rule, policy);
  if (rule !== undefined && rule !== got.rule)
    out.push(["rule", `expected rule ${rule}, got ${got.rule}`]);
  if (expected.check !== undefined && expected.check !== got.check)
    out.push(["check", `expected check ${expected.check}, got ${got.check}`]);
  return out;
}

function runCase(policy: Policy, suite: CaseSuite, c: PolicyCase): CaseResult {
  const at = (c.at ?? suite.at) as string;
  if ("write" in c) {
    const actor = suite.actors[c.write.as] as Actor;
    const existingRaw =
      c.write.existing === undefined ? undefined : buildItem(suite, c.write.existing, undefined);
    const existing = existingRaw === undefined ? undefined : parseItem(existingRaw);
    const raw = buildItem(suite, c.write.item, {
      ...(existingRaw === undefined ? {} : { id: existingRaw.id }),
      ...c.write.with,
    });
    const item = parseItem(raw);
    let got: CaseGot;
    const notes: string[] = [];
    if (existing !== undefined && !existing.success) {
      got = {
        decision: "deny",
        status: null,
        check: "schema",
        rule: SCHEMA_ID,
        reason: `the existing item ${c.write.existing} does not parse: ${issues(existing.error)}`,
      };
    } else if (!item.success) {
      // The plane denies an item that fails the schema under engram/write/schema (D6).
      got = {
        decision: "deny",
        status: null,
        check: "schema",
        rule: SCHEMA_ID,
        reason: `the item does not parse: ${issues(item.error)}`,
      };
    } else {
      const held = existing?.data;
      // The plane's own judgement (plane/write.ts judgeWrite): its provenance,
      // the gate, and the import cap's second judgement (review E2.20-5).
      const { provenanceNote, decision: d } = judgeWrite(
        policy,
        actor,
        item.data,
        held,
        new Map(),
        at,
      );
      notes.push(`provenance: ${provenanceNote}`);
      got = {
        decision: d.decision,
        status: d.status,
        check: d.check,
        rule: d.policy_id,
        reason: d.reason,
      };
    }
    return result(policy, c.name, "write", c.expect, got, notes);
  }
  const actor = suite.actors[c.read.as] as Actor;
  const item = parseItem(buildItem(suite, c.read.item, c.read.with));
  const purpose = c.read.purpose;
  const wrongPurpose = purposeProblem(policy, purpose);
  const got: CaseGot = item.success
    ? (() => {
        // Card GV10: a purpose the policy does not list refuses the read; an
        // item in the reader's reach above its clearance is out of it, before
        // the read filter judges status, ttl and validity (plane/read.ts).
        if (wrongPurpose !== null)
          return {
            decision: "deny" as const,
            status: null,
            check: "purpose",
            rule: CLEARANCE_ID,
            reason: wrongPurpose,
          };
        const on = clearanceOn(policy);
        const clearance = on
          ? `${clearanceText(policy, clearanceOf(policy, actor, purpose))}; item ${effectiveLevel(policy, item.data)} in ${effectiveCategory(policy, item.data)}`
          : undefined;
        const shown = clearance === undefined ? {} : { clearance };
        if (
          on &&
          reachable(policy, actor, item.data) &&
          !cleared(policy, actor, item.data, purpose)
        )
          return {
            decision: "deny" as const,
            status: null,
            check: "clearance",
            rule: CLEARANCE_ID,
            reason: `${actor.id} reading ${purpose === undefined ? "with no purpose" : `for ${purpose}`} is cleared for ${clearance}: above its clearance, the item is out of its reach`,
            ...shown,
          };
        const d = evaluateRead(policy, actor, item.data, at, c.read.valid_at ?? at);
        return {
          decision: d.admitted ? ("allow" as const) : ("deny" as const),
          status: null,
          check: d.check,
          rule: d.policy_id,
          reason: d.reason,
          ...shown,
        };
      })()
    : {
        decision: "deny",
        status: null,
        check: "schema",
        rule: SCHEMA_ID,
        reason: `the item does not parse: ${issues(item.error)}; no read could return it`,
      };
  return result(policy, c.name, "read", c.expect, got, []);
}

function result(
  policy: Pick<Policy, "id">,
  caseName: string,
  op: "write" | "read",
  expected: CaseExpect,
  got: CaseGot,
  notes: string[],
): CaseResult {
  const differs = differences(expected, got, policy);
  const passed = differs.length === 0;
  return {
    name: caseName,
    op,
    passed,
    mismatches: differs.map(([m]) => m),
    expected,
    got,
    explanation: passed
      ? []
      : [
          ...differs.map(([, line]) => line),
          `the ${op === "write" ? "write gate" : "read filter"}: ${got.decision} by ${got.rule} (check ${got.check}): ${got.reason}`,
          ...(got.clearance === undefined ? [] : [`clearance by category: ${got.clearance}`]),
          ...notes,
        ],
  };
}

/**
 * Run every case of `suite` against `policy`, in order. Throws
 * InvalidCallError (a 400 on the HTTP API) for a suite whose cross-references
 * do not resolve, or a policy that sets an option nothing builds yet, which
 * the deciders would silently ignore (card E2.14, as Plane.simulate refuses it).
 */
export function runCaseSuite(policy: Policy, suite: CaseSuite): CaseReport {
  // What the loader refuses, as POST /policy/diff refuses it (review
  // E2.20-9): an option nothing builds, a second rule for a key, a level
  // with no rule.
  refuseUnloadable("policy", policy);
  const problems = suiteProblems(suite);
  if (problems.length > 0)
    throw new InvalidCallError(
      `suite ${suite.suite}: ${problems.map((p) => `${p.path.join(".")}: ${p.message}`).join("; ")}`,
    );
  const results = suite.cases.map((c) => runCase(policy, suite, c));
  const passed = results.filter((r) => r.passed).length;
  return {
    suite: suite.suite,
    policy: `${policy.id} v${policy.version}`,
    total: results.length,
    passed,
    failed: results.length - passed,
    results,
  };
}
