// Card GV31, the fourteenth property of `make test-invariants` (the twelfth
// and thirteenth are reserved for cards GV10 and GV7): noninterference over
// the served app. For an asker A and two logs L1 and L2 that agree on
// everything A may read (noninterference-kit.ts says how the pairs are
// drawn), every route of the route table, called by A with the same body in
// the same order, answers A byte for byte alike outside the declared list
// (packages/server/src/disclosure.ts). On SQLite and embedded Postgres.
//
// Without the option the property runs in report mode: every difference it
// finds must be a declared field (kept or removed), and the run lists what
// each route exposes; each field the option removes must have differed in
// some run, so the option is shown to close a leak that exists. Under
// `responses.noninterference` every difference must be a kept field, and no
// removed field may appear in any answer. A planted leak (a field and a
// header counting the whole log) must be caught in both modes, so the kit
// is known to bite.
//
// ENGRAM_NONINTERFERENCE_RUNS sets the run count on SQLite (Postgres runs
// backend.runs of it); ENGRAM_NONINTERFERENCE_OUT names a folder the report
// is written to as JSON. A failure prints fast-check's seed and path.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createFakeAdapter } from "@engram/adapters";
import {
  type Actor,
  createPlane,
  currentItems,
  type Db,
  keepChain,
  loadPreset,
} from "@engram/core";
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import { z } from "zod";
import {
  type Backend,
  besideBackends,
  filePart,
  forEachBackend,
  sqliteBackend,
} from "../../core/test/db/backends.ts";
import { seedFor } from "../../core/test/generators.ts";
import { createApp } from "../src/app.ts";
import {
  covers,
  DISCLOSURE,
  DISCLOSURES,
  disclosureCoverage,
  disclosureLines,
  noninterferenceRefusal,
  noninterferent,
  withoutField,
} from "../src/disclosure.ts";
import { openApiDocument } from "../src/openapi.ts";
import { ROUTES } from "../src/routes.ts";
import { workspaceOf } from "../src/workspace.ts";
import {
  type Answer,
  arbCase,
  askerOf,
  type Case,
  callPlan,
  type Diff,
  declaredFor,
  EVICTION_VARIANTS,
  evictionCase,
  fieldDiffs,
  type HiddenOp,
  hiddenItemId,
  kitRequestPaths,
  type Plant,
  requestCoverage,
  resolvesAudience,
  runCase,
  SETUPS,
  type Setup,
  satisfies,
  settingsOf,
} from "./noninterference-kit.ts";

const RUNS = Number(process.env.ENGRAM_NONINTERFERENCE_RUNS ?? 12);

/**
 * The routes no call of which reaches its real branch (a 200 that is no
 * refusal and carries something), each with why; any other route must, and
 * a stale name here fails the suite.
 */
const NOT_REACHED: Record<string, string> = {
  bypass:
    "the route records a bypass a surface blocked, so its one answer is the deny event the block is (ADR 0014); there is no allowing branch to reach",
  distill:
    "Plane.distill is not implemented: the route answers 501 before it reads anything (docs/tasks/backlog.md)",
};

/**
 * Which Plane operations the hidden side generates (HiddenOp in
 * noninterference-kit.ts), against those card E1.4's stateful model
 * generates (packages/core/test/property/stateful.test.ts: write, read,
 * grant change, promote, retain, offboard, adopt, reopen, advance) and the
 * acts others can make out of A's reach:
 * - write: `write` (another person's scope or a team A is not in, granted to
 *   others or not, episodic or semantic), `denied` (a write the gate
 *   refuses), `matrix` and `fill` (a scope A's level may not read), `derive`
 *   (an item whose lineage names A's), `import` (a row imported as another's
 *   own), `fact` (a twin slot fact, card TW7), `supersede` (card L6's close);
 * - read: `read`; grant change: `regrant` (to others), `revoked` (a grant to
 *   A taken back), `expired` (a grant to A already ended), `withheld`,
 *   `facet-withheld` and `paused` (a grant to A kept back by its owner, by
 *   the item, its facet or a pause, card TW11; the facet one a witness only,
 *   card GV49's fix pass, so the random draws stay as they were);
 * - promote: `promote`, and `approval` (a widening that opens a request);
 * - retain: `retain` (a ttl sweep) and `fill` (a budget eviction);
 * - offboard: `offboard` (someone who shared nothing with A);
 * - adopt: `adopt` (a record put in a store outside the plane, adopted);
 * - lint: `lint`; consent: `consent`.
 * Not generated, with why: reopen (the served app holds one handle; a second
 * handle's acts are the same operations, which the core invariants cover
 * across handles); advance (the clock: hidden acts run between A's calls at
 * a time of their own, and A's calls at times keyed by A's calls, so a
 * hidden advance of A's clock would be a difference in A's own input); an
 * approval's expiry (it needs an approval route with an expiry, which no
 * registered preset has).
 */ const CALLS = callPlan({ asker: askerOf("person"), hidden: [] }).length;
/**
 * The index of A's first audit statement call, before which the operator
 * checkpoints, in a case whose hidden acts write two items or more (as the
 * keyed witness does): its requests name two hidden ids.
 */
const AUDIT = callPlan({
  asker: askerOf("person"),
  hidden: [hiddenItemId(1), hiddenItemId(2)],
}).findIndex((c) => c.route.id === "auditExport");

/**
 * Cases run before the random ones in both modes, so the rarer pairs are
 * always met whatever the seed draws: others filling a role scope A writes
 * to but may not read, under eviction and under protect_trusted; a withheld
 * item granted to A as the first hidden id A's requests name; a matrix-hidden
 * item; and others' acts spread through A's calls.
 */
const WITNESSES: Case[] = [
  { policy: "budget-evict", level: "team", hidden: [{ at: 0, op: { kind: "fill" } }] },
  { policy: "budget-trust", level: "team", hidden: [{ at: 0, op: { kind: "fill" } }] },
  { policy: "strict", level: "team", hidden: [{ at: 0, op: { kind: "matrix" } }] },
  {
    policy: "medium",
    level: "person",
    hidden: [
      { at: 0, op: { kind: "withheld" } },
      // Card GV49's fix pass: a facet withhold of a fact granted to A (the
      // audit statement named such an item to A before).
      { at: 0, op: { kind: "facet-withheld" } },
      { at: 0, op: { kind: "paused" } },
      {
        at: 1,
        op: { kind: "write", who: "bob", scope: "team:y", episodic: false, grantTo: "cat" },
      },
      { at: Math.floor(CALLS / 3), op: { kind: "read", who: "cat" } },
      { at: Math.floor(CALLS / 2), op: { kind: "regrant" } },
      { at: Math.floor((2 * CALLS) / 3), op: { kind: "offboard" } },
      { at: CALLS - 2, op: { kind: "lint" } },
    ],
  },
  // The review's cases (card GV31's fix pass): an item built on A's own, a
  // grant to A ended or taken back, and every other act others can make out
  // of A's reach, early and spread.
  {
    policy: "medium",
    level: "person",
    hidden: [
      { at: 0, op: { kind: "expired" } },
      { at: 0, op: { kind: "revoked" } },
      { at: 2, op: { kind: "derive" } },
      { at: 3, op: { kind: "supersede" } },
      { at: 3, op: { kind: "approval" } },
      { at: 4, op: { kind: "fact" } },
      { at: 4, op: { kind: "import" } },
      { at: 5, op: { kind: "adopt" } },
      { at: Math.floor(CALLS / 2), op: { kind: "derive" } },
    ],
  },
  { policy: "strict", level: "person", hidden: [{ at: 0, op: { kind: "expired" } }] },
  // The second review's case: the approval route for person scopes naming the
  // owner, under which questions, review-first marks and held answers exist,
  // with others asking each other and acting out of A's reach.
  {
    policy: "approval",
    level: "person",
    hidden: [
      { at: 0, op: { kind: "asked" } },
      { at: 0, op: { kind: "withheld" } },
      {
        at: 1,
        op: { kind: "write", who: "bob", scope: "person", episodic: false, grantTo: "none" },
      },
      { at: Math.floor(CALLS / 3), op: { kind: "read", who: "cat" } },
      { at: Math.floor(CALLS / 2), op: { kind: "asked" } },
      { at: Math.floor((2 * CALLS) / 3), op: { kind: "approval" } },
    ],
  },
  // The third review's cases: one per workspace setup other than plain (a
  // keyed log, a shredding one, the files store, a server with credentials,
  // one under the waiver), each with others' acts early and spread, so every
  // branch a setting opens is met in both modes whatever the seed draws.
  ...SETUPS.filter((s) => s !== "plain").map(
    (setup): Case => ({
      // The approval policy where the twin's holds and questions matter.
      policy: ["keys", "delegated", "delegate", "minted"].includes(setup) ? "approval" : "medium",
      level: "person",
      setup,
      hidden: [
        { at: 0, op: { kind: "withheld" } },
        { at: 0, op: { kind: "expired" } },
        {
          at: 1,
          op: { kind: "write", who: "bob", scope: "person", episodic: false, grantTo: "cat" },
        },
        { at: 2, op: { kind: "derive" } },
        { at: 3, op: { kind: "adopt" } },
        { at: Math.floor(CALLS / 3), op: { kind: "read", who: "cat" } },
        { at: Math.floor(CALLS / 2), op: { kind: "offboard" } },
        { at: Math.floor((2 * CALLS) / 3), op: { kind: "regrant" } },
        {
          at: CALLS - 4,
          op: { kind: "write", who: "dan", scope: "team:y", episodic: false, grantTo: "none" },
        },
        // On the keyed log, an act after the operator signs, before the first statement.
        ...(setup === "keyed"
          ? [{ at: AUDIT, op: { kind: "read" as const, who: "bob" as const } }]
          : []),
      ],
    }),
  ),
  {
    policy: "budget-trust",
    level: "team",
    setup: "keys",
    hidden: [{ at: 0, op: { kind: "fill" } }],
  },
  // Card GV10's fix pass: a colleague's lint of an item built on A's own,
  // whose evidence A's offboarding redacts (the erase count the option removes).
  {
    policy: "medium",
    level: "person",
    hidden: [
      { at: 1, op: { kind: "derive" } },
      { at: 5, op: { kind: "lint" } },
    ],
  },
  // Card GV10's fix pass: items above A's clearance (a labelled item in team:x,
  // one granted to A, one in an undeclared category) as the first hidden ids
  // A's requests name, and again spread through A's calls, at both levels, on
  // the text index, where a guard reads only its cleared partitions, and on
  // the store's own search.
  ...(["person", "team"] as const).flatMap((level): Case[] =>
    (["plain", "store"] as const).map((setup) => ({
      policy: "clearance",
      level,
      setup,
      hidden: [
        { at: 0, op: { kind: "above-clearance" } },
        {
          at: 1,
          op: { kind: "write", who: "bob", scope: "team:y", episodic: false, grantTo: "none" },
        },
        { at: Math.floor(CALLS / 3), op: { kind: "above-clearance" } },
        { at: Math.floor((2 * CALLS) / 3), op: { kind: "read", who: "bob" } },
      ],
    })),
  ),
];

/** Every property name a JSON Schema declares, at any depth. */
function propertyNames(schema: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(schema)) for (const s of schema) propertyNames(s, out);
  else if (typeof schema === "object" && schema !== null) {
    const props = (schema as { properties?: unknown }).properties;
    if (typeof props === "object" && props !== null) for (const k of Object.keys(props)) out.add(k);
    for (const v of Object.values(schema)) propertyNames(v, out);
  }
  return out;
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * Every field path a JSON Schema lets a request set: object properties at
 * any depth, array elements written `[]`, a record's keys `*`, through
 * `$ref`, `anyOf`, `oneOf` and `allOf`.
 */
function schemaPaths(schema: Record<string, unknown>): Set<string> {
  const defs = { ...(schema.$defs as object), ...(schema.definitions as object) } as Record<
    string,
    unknown
  >;
  const out = new Set<string>();
  const walk = (s: unknown, path: string, seen: ReadonlySet<string>) => {
    if (!isObj(s)) return;
    if (typeof s.$ref === "string") {
      const name = s.$ref.split("/").at(-1) as string;
      if (!seen.has(name)) walk(defs[name], path, new Set([...seen, name]));
    }
    for (const k of ["anyOf", "oneOf", "allOf"])
      if (Array.isArray(s[k])) for (const x of s[k] as unknown[]) walk(x, path, seen);
    if (isObj(s.properties))
      for (const [k, x] of Object.entries(s.properties)) {
        const p = path === "" ? k : `${path}.${k}`;
        out.add(p);
        walk(x, p, seen);
      }
    if (s.items !== undefined) walk(s.items, `${path}[]`, seen);
    if (Array.isArray(s.prefixItems))
      for (const x of s.prefixItems as unknown[]) walk(x, `${path}[]`, seen);
    if (isObj(s.additionalProperties)) walk(s.additionalProperties, `${path}.*`, seen);
  };
  walk(schema, "", new Set());
  return out;
}

/** Whether a schema path (its `*` any key) names the request path `p`. */
const namesPath = (schema: string, p: string) => {
  const a = schema.split(".");
  const b = p.split(".");
  return a.length === b.length && a.every((s, n) => s === "*" || s === b[n]);
};

/**
 * The request fields no call of the kit sets, by `route field` (a trailing
 * `.**` names a whole subtree), each with why: anything else a route's
 * request schema allows must be set by some call, so a field added to a
 * request without the kit setting it fails the selector test below. A name
 * the kit does set, or no schema has, is stale and fails too.
 */
const UNSET: Record<string, string> = Object.fromEntries(
  ["policyTest policy", "policyTest suite", "policyDiff candidate", "policyDiff ceiling"]
    .concat(["simulate policy", "simulate workload"])
    .map((k) => [
      `${k}.**`,
      "a document the route judges from the request alone: a policy, a policy test suite or a workload; the route reads no log (its handler names no workspace member but its policy, the selector test checks; simulate replays on scratch logs of its own), so whatever the document holds, its answer is the same in two logs",
    ]),
);

/**
 * The routes UNSET names whole documents of: each must read no log (their
 * handler names no workspace member but `policy`, or Plane.simulate, which
 * replays on scratch logs and stores of its own).
 */
const REQUEST_ONLY = ["policyTest", "policyDiff", "simulate"];

/**
 * What each thing a route's handler reads from outside its body is served by
 * (card GV31's third fix pass): the RouteContext's members and each
 * `workspace.X` or `deps.X` the server reads, by the setup (or the option,
 * `option`) that gives it a value other than the plain one, or why none
 * does. A name the server reads that is not here fails the test, as does a
 * name here it no longer reads.
 */
const SETTINGS: Record<string, readonly (Setup | "option")[] | string> = {
  // The handler's context.
  workspace: ["plain"],
  body: ["plain"],
  params: ["plain"],
  now: ["plain"],
  inProcess: ["plain"],
  credentialActor: ["keys", "delegate", "minted"],
  credentialDelegate: ["keys", "delegate"],
  credentialMinted: ["keys", "minted"],
  keyRecord: ["keys", "delegate", "minted"],
  // Card GV34: where a guard's audience ids resolve: the credentials of a
  // server with them, else the workspace's --audience-keys.
  audience: ["keys", "delegate", "minted", "waiver", "store", "batch", "governed"],
  viaKey: ["minted"],
  selfAsserted: ["waiver"],
  delegated: ["delegated", "delegate", "minted"],
  // Card GV23: the app's guard statistics, every setup's own; who may read
  // them (allowed in process and under the waiver, refused to a credential
  // --stats-reader does not name); and the guard's report into them.
  guardStats: ["plain"],
  statsAllowed: ["plain", "keys"],
  observeGuard: ["plain"],
  say: "a line on the operator's stderr before a one-shot command reads a whole store (card GV59d3): never in an answer, and a server, which reads its store in the background, is given none",
  annotate:
    "the decision export's span attributes (card GV1's stage timings), the operator's surface: the route passes them to the export and never to the answer, so no answer reads it",
  waitedMs:
    "card GV22: how long a guard waited for its turn under admission control, taken off its own deadline; it depends on the guards in flight, never on what the log holds (NONINTERFERENCE_LIMITS), and no setup of the kit has admission control, whose refusals packages/server/test/admission.test.ts covers",
  // What the workspace holds.
  plane: ["plain"],
  ended:
    "card GV21: whether this process still serves its log, its writer lease taken by another server or its connection closed for good; GET /health answers by it, in fixed words of the server alone that say nothing of what the log holds, and no setup of the kit loses its log (packages/server/test/health.test.ts covers both)",
  deps: ["plain"],
  policy: ["plain", "shred"],
  viewer: ["plain"],
  store: ["plain", "files"],
  adoption: ["plain"],
  ingestRoot: ["files"],
  responses: ["option"],
  // Card GV53 (card GV6's review): the mode the log's connection reports.
  durability:
    "the mode the server's connection commits under (card GV6), stated on GET /viewer: a setting of the server and its database, the same for every asker and for both logs of a pair, which no log's content sets; no setup opens a log under normal, since what a crash keeps is not an answer",
  // Card GV34: engram serve --audience-keys, where the workspace holds no credentials.
  audienceDirectory: ["waiver", "store", "batch", "governed"],
  // What the plane's deps hold, as the server reads them.
  db: ["plain", "keys", "waiver"],
  adapter: ["plain", "files"],
  digest: ["keyed", "shred"],
  keyProvider: ["shred"],
  newId: ["plain"],
  timer: ["plain"],
  planSeqs: ["option"],
  redactRetention: ["option"],
  // Card GV67: every setup's plane is on the text index but engram serve --retrieval store's.
  retrieval: ["store"],
  // Card GV6: engram serve --guard-batch builds the plane with the batch option.
  commit: ["batch"],
  // Card GV32b: a governed workspace (the plane option, and the workspace's
  // audit scope and recorder), as every served and CLI workspace is.
  governance: ["governed"],
  lintModel:
    "the model-based lints' model (card L3), injected by the runner; no served workspace sets it, and the plane never calls a model on a served route",
  lintNli: "the NLI tier's scorer (card L7), injected by the runner; no served workspace sets it",
  distillTasks:
    "card D1's session index for a replay's split, set by the runner's Distill pipeline; no served workspace sets it",
  ts: "a file name in a comment (workspace.ts), not a setting",
};

/** Every path an answer's body holds, array indices written []. */
function pathsOf(v: unknown, path = ""): string[] {
  if (Array.isArray(v)) return v.flatMap((x) => pathsOf(x, `${path}[]`));
  if (typeof v === "object" && v !== null)
    return Object.entries(v).flatMap(([k, x]) => {
      const p = path === "" ? k : `${path}.${k}`;
      return [p, ...pathsOf(x, p)];
    });
  return [];
}

interface Tally {
  runs: number;
  /** Undeclared differences by route and path, with one example. */
  undeclared: Map<string, Diff & { n: number }>;
  /** How often each declared entry covered a difference. */
  used: Map<string, number>;
  /** Hidden operation kinds that ran. */
  ran: Map<HiddenOp["kind"], number>;
  /** Removed fields still present in an answer under the option. */
  present: Set<string>;
  /** Routes some call of which reached its real branch. */
  reached: Set<string>;
  /** Workspace setups the cases ran on. */
  setups: Map<Setup, number>;
  /**
   * Card GV34: the guards naming an audience, by setup: refused, answered,
   * and, of those answered, how many returned something and how many returned
   * less than the same run's guard without an audience.
   */
  heard: Map<Setup, { refused: number; answered: number; returned: number; narrowed: number }>;
}

const entryKey = (e: { route: string; field: string; when?: string }) =>
  `${e.route} ${e.field}${e.when === undefined ? "" : ` (${e.when})`}`;

function tally(): Tally {
  return {
    runs: 0,
    undeclared: new Map(),
    used: new Map(),
    ran: new Map(),
    present: new Set(),
    reached: new Set(),
    setups: new Map(),
    heard: new Map(),
  };
}

/** Runs one case and folds what it found into `t`; returns the differences. */
async function judge(
  open: () => Db,
  c: Case,
  option: boolean,
  t: Tally,
  plant?: Plant,
): Promise<Diff[]> {
  t.runs++;
  t.setups.set(c.setup ?? "plain", (t.setups.get(c.setup ?? "plain") ?? 0) + 1);
  const removed = DISCLOSURES.filter((e) => e.under === "removed");
  const setup = c.setup ?? "plain";
  const heard = t.heard.get(setup) ?? { refused: 0, answered: 0, returned: 0, narrowed: 0 };
  t.heard.set(setup, heard);
  /** What the run's first guard, which names no audience, returned. */
  let alone: number | undefined;
  const result = await runCase(open, c, option, {
    ...(plant === undefined ? {} : { plant }),
    inspect: (route, a, b, asked) => {
      if (route === "guard") {
        const audience = (asked as { audience?: string[] }).audience;
        const items = (JSON.parse(a.text) as { items?: unknown[] }).items?.length ?? 0;
        if (audience === undefined) alone ??= items;
        else if (a.status !== 200) heard.refused++;
        else {
          heard.answered++;
          if (items > 0) heard.returned++;
          if (items < (alone ?? 0)) heard.narrowed++;
        }
      }
      if (!option) return;
      for (const answer of [a, b]) {
        let body: unknown;
        try {
          body = JSON.parse(answer.text);
        } catch {
          continue;
        }
        const paths = pathsOf(body);
        for (const e of removed.filter((x) => x.route === route))
          if (paths.some((p) => covers(e.field, p))) t.present.add(entryKey(e));
      }
    },
  });
  for (const k of result.ran) t.ran.set(k, (t.ran.get(k) ?? 0) + 1);
  for (const r of result.reached) t.reached.add(r);
  for (const d of result.diffs) {
    const e = declaredFor(d, option);
    if (e !== undefined) {
      t.used.set(entryKey(e), (t.used.get(entryKey(e)) ?? 0) + 1);
      continue;
    }
    const key = `${d.route} ${d.path}${d.when === undefined ? "" : ` (${d.when})`}`;
    const seen = t.undeclared.get(key);
    if (seen === undefined) t.undeclared.set(key, { ...d, n: 1 });
    else seen.n++;
  }
  return result.diffs;
}

/**
 * The witnesses, run once a backend and mode and judged by every test that
 * names them: their ids, clocks and order are fixed, so a second run gives the
 * same answers. Each test gets a tally of its own.
 */
const witnessed = new Map<string, Promise<{ t: Tally; diffs: Diff[] }>>();
async function witnesses(backend: Backend, option: boolean): Promise<{ t: Tally; diffs: Diff[] }> {
  const key = `${backend.name} ${option}`;
  const run = async () => {
    const t = tally();
    const diffs: Diff[] = [];
    for (const c of WITNESSES) diffs.push(...(await judge(() => backend.migrated(), c, option, t)));
    return { t, diffs };
  };
  const known = witnessed.get(key) ?? run();
  witnessed.set(key, known);
  const { t, diffs } = await known;
  return { t: structuredClone(t), diffs };
}

/**
 * Card GV34's vacuity guard: on every setup that resolves an audience, guards
 * naming one were answered, returned something and returned less than the
 * guard without one, so the property says something of a resolved audience;
 * on every setup, one naming an id no server holds was refused.
 */
function expectHeard(t: Tally) {
  for (const s of SETUPS) {
    const h = t.heard.get(s);
    expect(h?.refused ?? 0, `${s}: guards refused for their audience`).toBeGreaterThan(0);
    if (!resolvesAudience(s)) {
      expect(h?.answered, `${s} resolves no audience`).toBe(0);
      continue;
    }
    expect(h?.answered ?? 0, `${s}: guards answered for an audience`).toBeGreaterThan(0);
    expect(h?.returned ?? 0, `${s}: items returned to an audience`).toBeGreaterThan(0);
    expect(h?.narrowed ?? 0, `${s}: guards an audience narrowed`).toBeGreaterThan(0);
  }
}

/** The report: what each route exposes, and what the declared list does not cover. */
function report(t: Tally, mode: string) {
  const undeclared = [...t.undeclared.entries()].map(([key, d]) => ({
    key,
    n: d.n,
    l1: JSON.stringify(d.l1)?.slice(0, 160),
    l2: JSON.stringify(d.l2)?.slice(0, 160),
  }));
  const body = {
    mode,
    runs: t.runs,
    exposed: Object.fromEntries([...t.used.entries()].sort()),
    undeclared,
    removed_still_present: [...t.present].sort(),
    // The entries no difference used in these runs, and those of them the list marks unexercised.
    unused: DISCLOSURES.map(entryKey).filter((k) => !t.used.has(k)),
    unexercised: DISCLOSURES.filter((e) => e.unexercised !== undefined).length,
    not_reached: ROUTES.map((r) => r.id).filter((id) => !t.reached.has(id)),
    hidden_ops_ran: Object.fromEntries([...t.ran.entries()].sort()),
    setups_ran: Object.fromEntries([...t.setups.entries()].sort()),
  };
  const out = process.env.ENGRAM_NONINTERFERENCE_OUT;
  if (out !== undefined && out !== "") {
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, `${mode}.json`), `${JSON.stringify(body, null, 2)}\n`);
  }
  return body;
}

besideBackends("GV31: the declared list and the kit", () => {
  test("every route has requests and a declared entry, and neither names a route the table lacks", () => {
    const ids = ROUTES.map((r) => r.id);
    expect(disclosureCoverage(ids)).toEqual({ missing: [], stale: [] });
    expect(requestCoverage(ROUTES)).toEqual({ missing: [], stale: [] });
    const known = new Set(ids);
    expect(Object.keys(NOT_REACHED).filter((k) => !known.has(k))).toEqual([]);
  });

  test("every route whose answer can carry a log position removes it under the option, reached by the kit or not", () => {
    const missing: string[] = [];
    for (const r of ROUTES) {
      const names = propertyNames(z.toJSONSchema(r.response, { unrepresentable: "any" }));
      for (const name of [...names].filter((n) => n === "seq" || n.endsWith("_seq")))
        if (
          !(DISCLOSURE[r.id] ?? []).some(
            (f) => f.under === "removed" && f.field.split(".").at(-1) === name,
          )
        )
          missing.push(`${r.id} ${name}`);
    }
    expect(missing).toEqual([]);
  });

  test("the contract states the answer under the option: each changing route names a schema in which no removed field is required", () => {
    const doc = openApiDocument() as {
      paths: Record<string, Record<string, { responses: Record<string, Record<string, unknown>> }>>;
      components: { schemas: Record<string, Record<string, unknown>> };
    };
    const schemas = doc.components.schemas;
    expect(schemas.EventView, "EventView").toBeDefined();
    const removed = new Set(
      DISCLOSURES.filter((e) => e.under === "removed").map(
        (e) => e.field.split(".").at(-1) as string,
      ),
    );
    const requiredRemoved = (name: string, seen = new Set<string>()): string[] => {
      if (seen.has(name)) return [];
      seen.add(name);
      const found: string[] = [];
      const walk = (v: unknown) => {
        if (Array.isArray(v)) for (const x of v) walk(x);
        else if (v && typeof v === "object")
          for (const [k, x] of Object.entries(v)) {
            if (k === "$ref" && typeof x === "string")
              found.push(...requiredRemoved(x.replace("#/components/schemas/", ""), seen));
            else if (k === "required" && Array.isArray(x))
              found.push(...x.filter((f) => removed.has(String(f))).map((f) => `${name}.${f}`));
            else walk(x);
          }
      };
      walk(schemas[name]);
      return found;
    };
    let referenced = 0;
    for (const route of ROUTES) {
      const changes = (DISCLOSURE[route.id] ?? []).some((f) =>
        ["removed", "redacted", "nulled"].includes(f.under),
      );
      const op = doc.paths[`/api/v1${route.path}`]?.[route.method];
      const ni = op?.responses["200"]?.["x-engram-noninterference"] as
        | { schema: { $ref: string } }
        | undefined;
      expect(ni !== undefined, route.id).toBe(changes);
      if (ni === undefined) continue;
      referenced++;
      const name = ni.schema.$ref.replace("#/components/schemas/", "");
      expect(requiredRemoved(name), route.id).toEqual([]);
    }
    expect(referenced).toBeGreaterThan(50);
    // EventView is reached from the routes' answers under the option.
    expect(JSON.stringify(schemas)).toContain('"$ref":"#/components/schemas/EventView"');
  });

  // Card GV31's third fix pass: the third review found request fields and
  // workspace settings that select a route's branch set by no call of the
  // kit (an erasure's receipt, a log's digest key, the files store,
  // credentials), so a leak behind them went unseen.
  test("the selector test: every request field of every route is set by some kit call, or named with why", () => {
    const missing: string[] = [];
    const named = new Set<string>();
    for (const r of ROUTES) {
      if (r.request === undefined) continue;
      const allowed = schemaPaths(
        z.toJSONSchema(r.request, { unrepresentable: "any", io: "input" }) as Record<
          string,
          unknown
        >,
      );
      const set = [...kitRequestPaths(r.id)];
      for (const field of allowed) {
        const key = `${r.id} ${field}`;
        const subtree = Object.keys(UNSET).find(
          (k) =>
            k.endsWith(".**") && (key === k.slice(0, -3) || key.startsWith(`${k.slice(0, -2)}`)),
        );
        if (Object.hasOwn(UNSET, key) || subtree !== undefined) {
          named.add(subtree ?? key);
          continue;
        }
        if (!set.some((p) => namesPath(field, p))) missing.push(key);
      }
    }
    expect(missing, "request fields no kit call sets").toEqual([]);
    // The routes whose documents are named whole read no log: their
    // handler names no workspace member but its policy.
    for (const id of REQUEST_ONLY) {
      const route = ROUTES.find((r) => r.id === id);
      const members = [...String(route?.handler).matchAll(/\bworkspace\.(\w+(?:\.\w+)?)/g)].map(
        (m) => m[1] as string,
      );
      expect(route, id).toBeDefined();
      // Plane.simulate replays on scratch logs and stores of its own.
      expect(
        members.filter((m) => !m.startsWith("policy") && m !== "plane.simulate"),
        `${id} reads only the workspace's policy`,
      ).toEqual([]);
    }
    expect(
      Object.keys(UNSET).filter((k) => !named.has(k)),
      "named fields no schema has",
    ).toEqual([]);
    // A named field some call sets after all is stale.
    expect(
      Object.keys(UNSET)
        .filter((k) => !k.endsWith(".**"))
        .filter((k) => {
          const [route, field] = k.split(" ") as [string, string];
          return [...kitRequestPaths(route)].some((p) => namesPath(field, p));
        }),
      "named fields a kit call sets",
    ).toEqual([]);
  });

  test("the selector test: every setting a handler reads is given a value by some setup, or named with why", () => {
    const src = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");
    const files = readdirSync(new URL("../src/", import.meta.url)).filter((f) => f.endsWith(".ts"));
    const read = new Set<string>();
    for (const f of files) {
      for (const m of src(f).matchAll(/\b(?:workspace|deps)\.(\w+)/g)) read.add(m[1] as string);
      // And what a destructuring takes out of either: `const { store, deps } = workspace`.
      for (const m of src(f).matchAll(/\{([^{}]*)\}\s*=\s*(?:workspace(?:\.deps)?|deps)(?![.\w])/g))
        for (const name of (m[1] as string).split(","))
          if (/^\s*\w+\s*$/.test(name.split(":")[0] as string))
            read.add((name.split(":")[0] as string).trim());
    }
    // The handler's context, as RouteContext declares it.
    const context = /export interface RouteContext<Req> \{([\s\S]*?)\n\}/.exec(src("routes.ts"));
    expect(context, "RouteContext").not.toBeNull();
    for (const m of (context?.[1] ?? "").matchAll(/^ {2}(\w+)\??:/gm)) read.add(m[1] as string);
    // And every field of the plane's deps, which core reads to choose a branch.
    const plane = readFileSync(new URL("../../core/src/plane.ts", import.meta.url), "utf8");
    const deps = /export interface PlaneDeps \{([\s\S]*?)\n\}/.exec(plane);
    expect(deps, "PlaneDeps").not.toBeNull();
    for (const m of (deps?.[1] ?? "").matchAll(/^ {2}(\w+)\??:/gm)) read.add(m[1] as string);
    expect(
      [...read].filter((n) => !Object.hasOwn(SETTINGS, n)).sort(),
      "settings no setup serves",
    ).toEqual([]);
    expect(
      Object.keys(SETTINGS).filter((n) => !read.has(n)),
      "settings named that no handler reads",
    ).toEqual([]);
    // A deps field named as one no served workspace sets is set nowhere in the server.
    const server = files.map(src).join("\n");
    for (const [name, by] of Object.entries(SETTINGS))
      if (typeof by === "string" && by.includes("no served workspace sets it"))
        expect(server, `${name} is set by the server`).not.toMatch(new RegExp(`\\b${name}\\s*:`));
    for (const [name, by] of Object.entries(SETTINGS))
      if (typeof by === "string") expect(by.length, name).toBeGreaterThan(20);
      else for (const s of by) expect([...SETUPS, "option"], `${name} served by ${s}`).toContain(s);
  });

  // Card GV31's fourth review: a name map alone passes a setting no setup
  // really changes. Each setup a setting is mapped to must give the handler
  // a value other than the plain setup's (the option against no option).
  test("the selector test: each setup a setting is mapped to changes what the handler is given", async () => {
    const plain = await settingsOf("plain");
    const shaped = await settingsOf("plain", true);
    const bySetup = new Map<Setup, Record<string, string>>();
    const of = async (s: Setup) => {
      const known = bySetup.get(s);
      if (known !== undefined) return known;
      const got = await settingsOf(s);
      bySetup.set(s, got);
      return got;
    };
    const unchanged: string[] = [];
    for (const [name, by] of Object.entries(SETTINGS)) {
      if (typeof by === "string") continue;
      for (const s of by) {
        if (s === "plain") continue;
        const value = s === "option" ? shaped[name] : (await of(s))[name];
        if (value === plain[name]) unchanged.push(`${name} by ${s}: ${value}`);
      }
    }
    expect(unchanged, "settings a mapped setup leaves as the plain setup has them").toEqual([]);
  }, 120_000);

  test("a route added to the table without an entry fails the coverage check", () => {
    const ids = [...ROUTES.map((r) => r.id), "newRoute"];
    expect(disclosureCoverage(ids).missing).toEqual(["newRoute"]);
    // And a field added to a route's request that no kit call sets is found.
    const grown = schemaPaths(
      z.toJSONSchema(
        z.object({ actor: z.object({ id: z.string() }), text: z.string(), novel: z.string() }),
      ) as Record<string, unknown>,
    );
    const set = [...kitRequestPaths("read")];
    expect([...grown].filter((f) => !set.some((p) => namesPath(f, p)))).toEqual(["novel"]);
    expect(requestCoverage([...ROUTES, { id: "newRoute" }]).missing).toEqual(["newRoute"]);
    expect(disclosureCoverage(ids.filter((id) => id !== "read")).stale).toEqual(["read"]);
  });

  test("every entry has a reason; one limited to a request kind is kept or refuses it; a redaction names its pattern", () => {
    for (const e of DISCLOSURES) {
      expect(e.reason.length, entryKey(e)).toBeGreaterThan(20);
      if (e.under === "refused")
        expect(["seq-addressed", "whole-log"], entryKey(e)).toContain(e.when);
      if (e.unexercised !== undefined)
        expect(e.unexercised.length, entryKey(e)).toBeGreaterThan(20);
      // The server applies a redaction's pattern as it stands: no placeholder.
      if (e.under === "redacted" || e.under === "reworded") {
        // A reworded list (a statement's notes) is pinned by a constraint instead.
        if (e.under === "redacted" || e.constraint === undefined)
          expect(e.pattern, entryKey(e)).toBeDefined();
        if (e.pattern !== undefined)
          expect(e.pattern, entryKey(e)).not.toMatch(/\{(actor|item|scope|ref|policy|now|plan)\}/);
      }
      // Card GV31's third fix pass: nothing is kept whole. A free-text field
      // is kept by the pattern of what may differ, any other field by a
      // constraint on what each side may hold.
      if (e.under === "kept") {
        expect(
          e.pattern !== undefined || e.constraint !== undefined,
          `${entryKey(e)} is kept whole`,
        ).toBe(true);
        if (/(reason|plan|line|text)$/.test(e.field))
          expect(e.pattern, `${entryKey(e)} is free text kept whole`).toBeDefined();
      }
    }
    // Every loose part of a kept pattern is pinned: no `[^;]*`, `.*` or `\S+`.
    for (const e of DISCLOSURES.filter((x) => x.under === "kept" && x.pattern !== undefined))
      expect(e.pattern, entryKey(e)).not.toMatch(/\[\^;\]\*|\.\*|\\S\+|\\w\+/);
    expect(disclosureLines().length).toBeGreaterThanOrEqual(ROUTES.length);
  });

  test("field paths: covers, the diff and the removal agree", () => {
    expect(covers("event.seq", "event.seq")).toBe(true);
    expect(covers("event", "event.item.id")).toBe(true);
    expect(covers("events[].seq", "events[].seq")).toBe(true);
    expect(covers("**.seq", "done[].event.seq")).toBe(true);
    expect(covers("event.seq", "event.ts")).toBe(false);
    expect(covers("event.seq", "retention[].seq")).toBe(false);
    const a = { event: { seq: 4, ts: "t" }, events: [{ seq: 1 }, { seq: 2 }], n: 1 };
    const b = { event: { seq: 9, ts: "t" }, events: [{ seq: 1 }, { seq: 3 }], n: 1 };
    expect(fieldDiffs(a, b).map((d) => d.path)).toEqual(["event.seq", "events[].seq"]);
    expect(fieldDiffs({ x: [1] }, { x: [1, 2] }).map((d) => d.path)).toEqual(["x"]);
    expect(withoutField(a, "events[].seq")).toEqual({ ...a, events: [{}, {}] });
    expect(withoutField(a, "**.seq")).toEqual({ event: { ts: "t" }, events: [{}, {}], n: 1 });
    expect(withoutField({ done: null }, "done.event.seq")).toEqual({ done: null });
    // The answer as given is left untouched.
    expect(a.event.seq).toBe(4);
  });

  test("the option removes and redacts the declared fields, refuses a seq-addressed request, and leaves the rest", () => {
    const read = { event: { id: "e", seq: 41, reason: "r" }, items: [], sync: null };
    expect(noninterferent("read", read)).toEqual({
      event: { id: "e", reason: "r" },
      items: [],
      sync: null,
    });
    expect(read.event.seq).toBe(41);
    const exported = {
      rows: [
        {
          portability_reason:
            "provided: kind user; written through the plane by person:ann at seq 10",
          events: [{ seq: 10, id: "e" }],
        },
      ],
    };
    expect(noninterferent("export", exported)).toEqual({
      rows: [
        {
          portability_reason: "provided: kind user; written through the plane by person:ann",
          events: [{ id: "e" }],
        },
      ],
    });
    expect(noninterferent("health", { status: "ok" })).toEqual({ status: "ok" });
    // A route with nothing declared is answered as it is.
    expect(DISCLOSURE.explainAbsent).toEqual([]);
    expect(noninterferent("explainAbsent", { item_id: "r", seq: 3 })).toEqual({
      item_id: "r",
      seq: 3,
    });
    // A read reason keeps what it returned and loses its counts.
    expect(
      noninterferent("read", {
        event: {
          reason:
            "returned 6 of 9 candidates; 3 filtered (1 outside the validity window, 0 not active, 0 past their ttl, 2 by a grant's class or expiry); items outside the reader's reach are not counted",
        },
      }),
    ).toEqual({
      event: { reason: "returned 6; items outside the reader's reach are not counted" },
    });
    expect(noninterferenceRefusal("events", { actor: {}, after: 3 })).toContain("after");
    expect(noninterferenceRefusal("eventAttestations", { actor: {}, seqs: [1] })).toContain("seqs");
    expect(
      noninterferenceRefusal("scopeDiff", { scope: "team:x", from: { seq: 2 } }),
    ).toBeDefined();
    expect(
      noninterferenceRefusal("scopeDiff", { scope: "team:x", from: { at: "t" } }),
    ).toBeUndefined();
    expect(noninterferenceRefusal("events", { actor: {} })).toBeUndefined();
  });
});

/** A planted leak: a field and a header counting every item of the log, hidden ones included. */
const PLANTED: Plant = (route, answer: Answer, db) => {
  if (route !== "health" && route !== "policy") return answer;
  const count = currentItems(db).length;
  const body = JSON.parse(answer.text) as Record<string, unknown>;
  return {
    ...answer,
    headers: { ...answer.headers, "x-planted-items": String(count) },
    text: JSON.stringify({ ...body, planted_items: count }),
  };
};

besideBackends("GV31: the kit bites", () => {
  const one: Case = {
    policy: "medium",
    level: "person",
    hidden: [
      {
        at: 0,
        op: { kind: "write", who: "bob", scope: "team:y", episodic: false, grantTo: "none" },
      },
    ],
  };
  for (const option of [false, true])
    test(`a planted leak on health and policy is found ${option ? "under" : "without"} the option`, async () => {
      const t = tally();
      await judge(() => sqliteBackend.migrated(), one, option, t, PLANTED);
      const keys = [...t.undeclared.keys()];
      for (const k of [
        "health planted_items",
        "health header:x-planted-items",
        "policy planted_items",
        "policy header:x-planted-items",
      ])
        expect(keys, k).toContain(k);
    });

  // The review's three plants (card GV31's fix pass): each a leak the first
  // declared list let through, as broad kept entries covered it.
  const count = (db: Db) => currentItems(db).length;
  /** How many events the log holds, which every act appends to. */
  const logSize = (db: Db) => Number(db.prepare("SELECT count(*) AS n FROM events").get()?.n ?? 0);
  const withBody = (answer: Answer, change: (b: Record<string, unknown>) => void): Answer => {
    const body = JSON.parse(answer.text) as Record<string, unknown>;
    change(body);
    return { ...answer, text: JSON.stringify(body) };
  };
  /** The write under the first hidden id, the one call whose answer kept entries cover. */
  const heldWrite = (route: string, answer: Answer) =>
    route === "write" &&
    answer.status === 200 &&
    (JSON.parse(answer.text) as { event: { item_id: string | null } }).event.item_id ===
      hiddenItemId(1);
  const PLANTS: Record<string, { plant: Plant; caught: string; option: boolean }> = {
    "a count of every item appended to a write's event reason": {
      plant: (route, answer, db) =>
        route !== "write" || answer.status !== 200
          ? answer
          : withBody(answer, (b) => {
              const e = b.event as { reason: string };
              e.reason = `${e.reason}; ${count(db)} items`;
            }),
      caught: "write event.reason",
      option: false,
    },
    "the guard's filtered set to a count of every item": {
      plant: (route, answer, db) =>
        route !== "guard" || answer.status !== 200
          ? answer
          : withBody(answer, (b) => {
              b.filtered = count(db);
            }),
      // Declared and removed: under the option the field is still answered.
      caught: "guard filtered",
      option: true,
    },
    // The second review's plant: on a write under a held id only, the held
    // item's scope size after the gate's own clause.
    "the held item's scope size appended to the reason of a write under a held id": {
      plant: (route, answer, db) => {
        if (route !== "write" || answer.status !== 200) return answer;
        const body = JSON.parse(answer.text) as {
          event: { item_id: string | null; reason: string };
        };
        if (body.event.item_id !== hiddenItemId(1)) return answer;
        const held = currentItems(db).find((i) => i.id === hiddenItemId(1));
        const size = currentItems(db).filter((i) => i.scope === held?.scope).length;
        return withBody(answer, (b) => {
          const e = b.event as { reason: string };
          e.reason = `${e.reason}; ${size} items in its scope`;
        });
      },
      caught: "write event.reason",
      option: true,
    },
    // The third review's plant, and two of ours, on the kept fields of a write
    // under a held id that are not text: an object, a number and a key.
    "the held-id write's event item replaced by an object carrying the log's size": {
      plant: (route, answer, db) =>
        heldWrite(route, answer)
          ? withBody(answer, (b) => {
              (b.event as Record<string, unknown>).item = { events_in_log: logSize(db) };
            })
          : answer,
      caught: "write event.item",
      option: true,
    },
    "the held-id write's item confidence set from the log's size": {
      plant: (route, answer, db) =>
        heldWrite(route, answer)
          ? withBody(answer, (b) => {
              const item = b.item as Record<string, unknown> | null;
              if (item !== null) item.confidence = logSize(db) / 1000;
            })
          : answer,
      caught: "write item",
      option: true,
    },
    "a key carrying the log's size added to the held-id write's item": {
      plant: (route, answer, db) =>
        heldWrite(route, answer)
          ? withBody(answer, (b) => {
              const item = b.item as Record<string, unknown> | null;
              if (item !== null) item.in_log = logSize(db);
            })
          : answer,
      caught: "write item",
      option: false,
    },
    "a count of every item appended to a plan": {
      plant: (route, answer, db) =>
        route !== "actsPlan" || answer.status !== 200
          ? answer
          : withBody(answer, (b) => {
              if (typeof b.plan === "string") b.plan = `${b.plan}; ${count(db)} items`;
            }),
      caught: "actsPlan plan",
      // Card GV31's third fix pass: the plan is reworded, no longer kept, so
      // under the option it may not differ at all.
      option: true,
    },
  };
  for (const [name, { plant, caught, option }] of Object.entries(PLANTS))
    test(`the review's plant is caught: ${name}`, async () => {
      const t = tally();
      await judge(() => sqliteBackend.migrated(), one, option, t, plant);
      const found = [...t.undeclared.keys(), ...t.present];
      expect(
        found.some((k) => k.startsWith(caught)),
        `${caught} in ${JSON.stringify(found)}`,
      ).toBe(true);
    });
});

// The review of card GV32b: the process A started records bob's membership
// changes under A's id; none of them may move what A is answered.
besideBackends("GV31: a governed workspace A itself started", () => {
  for (const option of [false, true])
    test(`bob's recorded membership changes are in no answer to A ${option ? "under" : "without"} the option`, async () => {
      const op = { kind: "read", who: "bob" } as const;
      const c: Case = {
        policy: "medium",
        level: "person",
        setup: "governed",
        hidden: [0, 3, 9].map((at) => ({ at, op })),
      };
      const answered: string[] = [];
      const { diffs, ran } = await runCase(() => sqliteBackend.migrated(), c, option, {
        inspect: (route, a, b) => {
          if (a.text.includes("engram/policy/change")) answered.push(route);
          for (const text of [a.text, b.text]) expect(text, route).not.toContain("role:hidden-");
        },
      });
      expect(ran).toHaveLength(3);
      // A's own record is reached: the timeline shows A the policy change it made.
      expect(answered).toContain("events");
      expect(diffs.filter((d) => declaredFor(d, option) === undefined)).toEqual([]);
    });
});

besideBackends("GV31: the option closes what it removes", () => {
  test("judged by the kept fields alone, the property fails without the option on each route the option changes, and holds with it", async () => {
    const kept = DISCLOSURES.filter((e) => e.under === "kept");
    const failing = async (option: boolean) => {
      const routes = new Set<string>();
      for (const d of (await witnesses(sqliteBackend, option)).diffs)
        if (declaredFor(d, true, kept) === undefined && d.when !== "seq-addressed")
          routes.add(d.route);
      return [...routes].sort();
    };
    const without = await failing(false);
    // Every route whose fields the option removes, redacts or nulls, and that the witnesses reach.
    const changed = [
      ...new Set(
        DISCLOSURES.filter((e) => ["removed", "redacted", "nulled"].includes(e.under))
          .map((e) => e.route)
          .filter((r) => !DISCLOSURES.some((e) => e.route === r && e.unexercised !== undefined)),
      ),
    ].sort();
    console.info(
      `[GV31] failing without the option, by the kept fields alone: ${without.join(", ")}`,
    );
    for (const r of ["read", "write", "events", "export", "auditExport", "lineage", "withholds"])
      expect(without, r).toContain(r);
    expect(
      changed.filter((r) => !without.includes(r)),
      "changed routes the witnesses never failed",
    ).toEqual([]);
    expect(await failing(true)).toEqual([]);
  }, 600_000);
});

// Card GV31's fourth review: a budget eviction in a scope the asker may read
// counted every reader's reads and named counts, seqs and ids, and the
// random cases never met one (the only budget was in a scope the asker could
// not read). Each variant is a pair of its own: without the option every
// difference is declared, the reworded reason among them; under it only the
// kept channels (which item utility retires, whether a write evicts) differ,
// and every reason is the redacted wording.
// Card GV31's fourth review: the audit route's refusal of a broken log named
// the break's check and detail (a chain position, a seq) under the option.
besideBackends("GV31: a broken log's refusal under the option", () => {
  test("names no chain position or seq under the option, and the break without it", async () => {
    const answer = async (option: boolean) => {
      const db = sqliteBackend.migrated();
      let salts = 0;
      keepChain(db, { salt: () => Buffer.alloc(32, ++salts) });
      let n = 0;
      const deps = {
        db,
        adapter: createFakeAdapter(),
        policy: loadPreset("medium"),
        newId: () => `01930009-0000-7000-8000-${String(++n).padStart(12, "0")}`,
      };
      const ann: Actor = {
        id: "person:ann",
        level: "person",
        memberships: ["person:ann"],
        source: "user",
      };
      const plane = createPlane(deps);
      for (const k of [1, 2])
        await plane.write(
          ann,
          {
            id: `01930009-0000-7000-8000-1000000000${k}0`,
            class: "semantic",
            scope: "person:ann",
            owner: "person:ann",
            content: `note ${k}`,
            provenance: {
              kind: "user",
              ref: "t",
              hash: `sha256:${"0".repeat(64)}`,
              actor: "person:ann",
            },
            confidence: 0.9,
            valid_from: "2026-11-01T00:00:00.000Z",
            valid_to: null,
            ttl: null,
            grants: [],
            version: 1,
            lineage: [],
            status: "active",
            store_ref: null,
            schema_version: 1,
          } as never,
          "2026-12-01T00:00:00.000Z",
        );
      // An edit of the first event's stored body: the chain breaks there.
      db.prepare("UPDATE events SET body = replace(body, 'note 1', 'note 9') WHERE seq = 0").run();
      const app = createApp(
        workspaceOf(deps, option ? { responses: { noninterference: true } } : {}),
        { port: 7313, now: () => "2026-12-02T00:00:00.000Z" },
      );
      const r = await app.fetch(
        new Request("http://127.0.0.1:7313/api/v1/audit/export", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            actor: ann,
            from: "2000-01-01T00:00:00.000Z",
            to: "2100-01-01T00:00:00.000Z",
          }),
        }),
      );
      db.close();
      return { status: r.status, text: await r.text() };
    };
    const plain = await answer(false);
    expect(plain.status).toBe(400);
    expect(plain.text).toMatch(/does not verify \(\w+/);
    const shaped = await answer(true);
    expect(shaped.status).toBe(400);
    expect(shaped.text).toContain("the log does not verify, so no statement is given");
    expect(shaped.text).not.toMatch(/\d/);
  });
});

/** `register` in this file itself and in the companion `part`, and nothing in the other (filePart). */
const inPart = <T extends typeof describe | typeof test>(
  register: T,
  part: "postgres" | "postgres-option",
): T => (filePart() === undefined || filePart() === part ? register : ((() => {}) as unknown as T));

inPart(describe, "postgres")("GV31: budget evictions in a scope the asker reads", () => {
  forEachBackend((backend: Backend) => {
    // Card GV54, item 17: three tests below judge the same pairs of logs, each
    // made and asked in full, its ids, clock and order fixed. So each pair is made
    // once, by whichever test asks first, and a test run by name makes its own.
    const made = new Map<string, Promise<Diff[]>>();
    const evictions = (variant: (typeof EVICTION_VARIANTS)[number], option: boolean) => {
      const key = `${variant} ${option}`;
      const known = made.get(key) ?? evictionCase(() => backend.migrated(), variant, option);
      made.set(key, known);
      return known;
    };
    for (const variant of EVICTION_VARIANTS)
      for (const option of [false, true])
        test(`${variant} ${option ? "under" : "without"} the option: every difference is declared${option ? ", and only kept channels differ" : ""}`, async () => {
          const diffs = await evictions(variant, option);
          const undeclared = diffs.filter((d) => declaredFor(d, option) === undefined);
          expect(
            undeclared.map((d) => `${d.path}: ${JSON.stringify(d.l1)} | ${JSON.stringify(d.l2)}`),
          ).toEqual([]);
          const used = new Set(diffs.map((d) => declaredFor(d, option)?.field));
          if (variant === "utility-coread") {
            // The channel is reported in both modes: the victim moved.
            expect([...used]).toContain("retention[].item_id");
            if (!option) expect([...used]).toContain("retention[].reason");
          }
          if (variant === "utility-withhold") {
            expect([...used]).toContain("retention");
            // A sweep that retires a withheld item answers nothing of it (the sixth check).
          }
          if (variant === "protect-withhold") expect([...used]).toContain("event.decision");
          // The sixth check: for A, the world with a withheld victim is the world
          // without it; only the log's positions differ, and those not under the option.
          if (variant === "withheld-victim") {
            if (option) expect(diffs).toEqual([]);
            // Only the log's positions: no eviction, decision, event or count of it.
            else
              for (const d of diffs)
                expect(
                  ["retention", "retention[].item_id", "events[]", "event.decision"],
                  `${d.route} ${d.path}`,
                ).not.toContain(declaredFor(d, option)?.field);
          }
          if (variant === "utility-coread" && option) expect([...used]).toContain("events[]");
          if (variant === "recency" && !option) expect([...used]).toContain("retention[].reason");
          if (option)
            for (const d of diffs)
              expect(JSON.stringify([d.l1, d.l2])).not.toMatch(/holds \d+|reads returned|seq \d+/);
        });
    test("every eviction-choice entry of the declared list is used by some variant, reworded ones without the option and kept ones under it", async () => {
      const used = new Set<string>();
      for (const option of [false, true])
        for (const variant of EVICTION_VARIANTS)
          for (const d of await evictions(variant, option)) {
            const e = declaredFor(d, option);
            if (e?.when === "eviction-choice") used.add(`${e.field} ${e.under}`);
          }
      const declared = DISCLOSURES.filter((e) => e.when === "eviction-choice").map(
        (e) => `${e.field} ${e.under}`,
      );
      expect(declared.length).toBeGreaterThanOrEqual(12);
      expect(declared.filter((f) => !used.has(f))).toEqual([]);
    });
    // The sixth check: an event's id is pinned to an item the asker may read,
    // and a reworded event accepts only the wording core gives, so a pair whose
    // other side names any other id, or says anything else, is undeclared.
    test("an events[] difference naming an item the asker may not read, or worded otherwise, is undeclared", async () => {
      const stranger = "00000000-0000-4000-8000-0000000000ff";
      const bend = (d: Diff, change: (e: Record<string, unknown>) => void): Diff => {
        const b2 = structuredClone(d.ctx?.b2) as { events?: Record<string, unknown>[] };
        for (const e of b2.events ?? []) change(e);
        return { ...d, ctx: { ...(d.ctx as NonNullable<Diff["ctx"]>), b2 } };
      };
      for (const option of [false, true]) {
        const hits: Diff[] = [];
        for (const variant of EVICTION_VARIANTS)
          for (const d of await evictions(variant, option))
            if (d.route === "events" && declaredFor(d, option)?.field === "events[]") hits.push(d);
        expect(
          hits.length,
          `events[] differences ${option ? "under" : "without"} the option`,
        ).toBeGreaterThan(0);
        for (const d of hits) {
          const named = bend(d, (e) => {
            if (e.item_id !== null) e.item_id = stranger;
          });
          expect(declaredFor(named, option), `${d.path} with a stranger's id`).toBeUndefined();
          const worded = bend(d, (e) => {
            e.reason = "any other words at all";
          });
          expect(declaredFor(worded, option), `${d.path} worded otherwise`).toBeUndefined();
        }
      }
    });
  });
});

// Card GV31's seventh fix pass: an id pinned to the asker's items is also of
// the request's item's scope and class where the request names an item (a
// budget's victim is of the written item's scope and class).
const inTheFile = filePart() === undefined ? test : ((() => {}) as unknown as typeof test);
inTheFile(
  "asker-item holds for an item the asker may read of the request's scope and class, and for no other",
  () => {
    const x = "00000000-0000-4000-8000-0000000000aa";
    const readable = new Map([[x, { scope: "person:a", class: "semantic" }]]);
    const ctx = (req: unknown) => ({
      req,
      b1: null,
      b2: null,
      now: "2026-01-01T00:00:00Z",
      policy: "p",
      readable: [readable, readable] as [typeof readable, typeof readable],
      side: 0 as const,
    });
    const c = { kind: "asker-item" } as const;
    expect(satisfies(c, x, ctx({}))).toBe(true);
    expect(satisfies(c, x, ctx({ item: { scope: "person:a", class: "semantic" } }))).toBe(true);
    expect(satisfies(c, x, ctx({ item: { scope: "person:a", class: "episodic" } }))).toBe(false);
    expect(satisfies(c, x, ctx({ item: { scope: "team:b", class: "semantic" } }))).toBe(false);
    expect(satisfies(c, "00000000-0000-4000-8000-0000000000bb", ctx({}))).toBe(false);
  },
);

describe("GV31: noninterference over the served app", () => {
  forEachBackend((backend: Backend) => {
    // A run is some 230 calls on each of two logs; on Postgres every
    // statement is a round trip, so it runs a quarter as many (at least 4)
    // beside the witnesses.
    const runs = backend.name === "postgres" ? Math.max(4, Math.ceil(RUNS / 4)) : RUNS;
    inPart(test, "postgres")(
      "report mode: every difference without the option is a declared field, and each removed field leaks without it",
      async () => {
        const { t } = await witnesses(backend, false);
        const name = `${backend.name} GV31 report`;
        await fc.assert(
          fc.asyncProperty(arbCase(CALLS), async (c) => {
            await judge(() => backend.migrated(), c, false, t);
          }),
          { numRuns: runs, seed: seedFor(name) },
        );
        const r = report(t, `report-${backend.name}`);
        console.info(`[GV31] ${backend.name} report mode: ${JSON.stringify(r, null, 2)}`);
        expect(r.undeclared, "differences outside the declared list").toEqual([]);
        // Every entry differed in some run, or says why no pair reaches it; an
        // entry that says so and differed is stale. The count is printed.
        // The eviction channels are the eviction cases' own (their suite checks each is used).
        const silent = DISCLOSURES.filter(
          (e) => !t.used.has(entryKey(e)) && e.when !== "eviction-choice",
        );
        console.info(
          `[GV31] ${backend.name}: ${DISCLOSURES.length} entries, ${silent.length} exercised by no pair, ${r.unexercised} marked so`,
        );
        expect(
          silent.filter((e) => e.unexercised === undefined).map(entryKey),
          "entries no pair exercised that do not say so",
        ).toEqual([]);
        expect(
          DISCLOSURES.filter((e) => e.unexercised !== undefined && t.used.has(entryKey(e))).map(
            entryKey,
          ),
          "entries marked unexercised that a pair exercised",
        ).toEqual([]);
        // Every route reached its real branch in some call, but those named with why.
        expect(
          r.not_reached.filter((id) => !Object.hasOwn(NOT_REACHED, id)),
          "routes every call of which was a refusal or empty",
        ).toEqual([]);
        expect(
          Object.keys(NOT_REACHED).filter((id) => t.reached.has(id)),
          "routes named as not reached that were",
        ).toEqual([]);
        // Not vacuous: hidden operations of every kind ran.
        for (const k of [
          "write",
          "withheld",
          "facet-withheld",
          "paused",
          "regrant",
          "read",
          "offboard",
          "derive",
          "expired",
          "revoked",
          "supersede",
          "approval",
          "fact",
          "import",
          "adopt",
          "fill",
          "matrix",
          "above-clearance",
        ] as const)
          expect(t.ran.get(k) ?? 0, `${k} never ran`).toBeGreaterThan(0);
        // And on every workspace setup (card GV31's third fix pass).
        for (const s of SETUPS)
          expect(t.setups.get(s) ?? 0, `setup ${s} never ran`).toBeGreaterThan(0);
        expectHeard(t);
      },
      900_000,
    );

    inPart(test, "postgres-option")(
      "under responses.noninterference the property holds: only kept fields differ, and no removed field is answered",
      async () => {
        const { t } = await witnesses(backend, true);
        const name = `${backend.name} GV31 noninterference`;
        expect([...t.undeclared.keys()], "the witnesses under the option").toEqual([]);
        await fc.assert(
          fc.asyncProperty(arbCase(CALLS), async (c) => {
            await judge(() => backend.migrated(), c, true, t);
            // Inside the property, so fast-check shrinks a failing case and prints its seed.
            if (t.undeclared.size > 0 || t.present.size > 0)
              throw new Error(
                `differences outside the kept fields: ${JSON.stringify(report(t, `noninterference-${backend.name}`).undeclared)}; removed fields still answered: ${[...t.present].join(", ")}`,
              );
          }),
          { numRuns: runs, seed: seedFor(name) },
        );
        const r = report(t, `noninterference-${backend.name}`);
        console.info(`[GV31] ${backend.name} under the option: ${JSON.stringify(r, null, 2)}`);
        expect(r.undeclared, "differences outside the kept fields").toEqual([]);
        expect(r.removed_still_present, "removed fields still answered").toEqual([]);
        expectHeard(t);
      },
      900_000,
    );
  });
});
