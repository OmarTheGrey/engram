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
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { currentItems, type Db } from "@engram/core";
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import { z } from "zod";
import { type Backend, forEachBackend, sqliteBackend } from "../../core/test/db/backends.ts";
import { seedFor } from "../../core/test/generators.ts";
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
import { ROUTES } from "../src/routes.ts";
import {
  type Answer,
  arbCase,
  askerOf,
  type Case,
  callPlan,
  type Diff,
  declaredFor,
  fieldDiffs,
  type HiddenOp,
  type Plant,
  requestCoverage,
  runCase,
} from "./noninterference-kit.ts";

const RUNS = Number(process.env.ENGRAM_NONINTERFERENCE_RUNS ?? 12);

/**
 * The entries the option changes that the kit's pairs never make differ,
 * each with why; every other removed, redacted or refused entry must differ
 * in some run of report mode, so the option is shown closing a leak that is
 * there. A stale name here fails the suite.
 */
const UNEXERCISED: Record<string, string> = {
  "approvalsBatch **.seq":
    "an event reaches the answer only through a planned request of an ingest batch of the asker's own staged rows (card TW24); the kit stages none",
  "seeConsent **.declared_seq":
    "only an agent's declaration is marked seen (card TW40's review, F6); the kit's asker acts as the person, so its mark is refused with no opt-out in the answer",
  "auditExport statement.predicate.log.head_signed":
    "it differs only when a signed checkpoint sits at one log's head and not the other's; the kit's operator checkpoint is unsigned",
  "conflicts **.seq":
    "a conflict is an open contradiction finding, which only the model-based lints make (card L3); the kit calls no model",
  "resolveConflict **.seq":
    "a conflict is an open contradiction finding, which only the model-based lints make (card L3); the kit calls no model",
  "twinAnswer **.seq":
    "an answer is recorded only for another actor's ask of the asker's twin, which the asker's own record of disclosures shows (card TW14): an ask only L2 holds breaks the pair's agreement, and the shared history holds none",
  "twinHoldMarks **.set_seq":
    "a review-first mark needs an approval route for person scopes naming owner (card TW18); no registered preset has one",
  "twinHoldMark **.set_seq":
    "a review-first mark needs an approval route for person scopes naming owner (card TW18); no registered preset has one",
  "twinHoldUnmark **.set_seq":
    "a review-first mark needs an approval route for person scopes naming owner (card TW18); no registered preset has one",
  "twinGrantFacet **.seq":
    "the act's entries name events by id; an event is answered only in `stopped`, when a store failure stops the act, which the kit's fake store never does",
  "notices **.seq":
    "a notice is an act an agent made for the asker under delegated authority (card TW62); the kit's asker makes its acts itself",
};
const CALLS = callPlan({ asker: askerOf("person"), hidden: [] }).length;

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
  };
}

/** Runs one case and folds what it found into `t`. */
async function judge(open: () => Db, c: Case, option: boolean, t: Tally, plant?: Plant) {
  t.runs++;
  const removed = DISCLOSURES.filter((e) => e.under === "removed" && e.when === undefined);
  const result = await runCase(open, c, option, {
    ...(plant === undefined ? {} : { plant }),
    inspect: (route, a, b) => {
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
    // The entries no difference used in these runs.
    unused: DISCLOSURES.map(entryKey).filter((k) => !t.used.has(k)),
    hidden_ops_ran: Object.fromEntries([...t.ran.entries()].sort()),
  };
  const out = process.env.ENGRAM_NONINTERFERENCE_OUT;
  if (out !== undefined && out !== "") {
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, `${mode}.json`), `${JSON.stringify(body, null, 2)}\n`);
  }
  return body;
}

describe("GV31: the declared list and the kit", () => {
  test("every route has requests and a declared entry, and neither names a route the table lacks", () => {
    const ids = ROUTES.map((r) => r.id);
    expect(disclosureCoverage(ids)).toEqual({ missing: [], stale: [] });
    expect(requestCoverage(ROUTES)).toEqual({ missing: [], stale: [] });
    const keys = new Set(DISCLOSURES.map(entryKey));
    expect(Object.keys(UNEXERCISED).filter((k) => !keys.has(k))).toEqual([]);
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

  test("a route added to the table without an entry fails the coverage check", () => {
    const ids = [...ROUTES.map((r) => r.id), "newRoute"];
    expect(disclosureCoverage(ids).missing).toEqual(["newRoute"]);
    expect(requestCoverage([...ROUTES, { id: "newRoute" }]).missing).toEqual(["newRoute"]);
    expect(disclosureCoverage(ids.filter((id) => id !== "read")).stale).toEqual(["read"]);
  });

  test("every entry has a reason; one limited to a request kind is kept or refuses it; a redaction names its pattern", () => {
    for (const e of DISCLOSURES) {
      expect(e.reason.length, entryKey(e)).toBeGreaterThan(20);
      if (e.when !== undefined) expect(["kept", "refused"], entryKey(e)).toContain(e.under);
      if (e.under === "refused") expect(e.when, entryKey(e)).toBe("seq-addressed");
      if (e.under === "redacted") expect(e.pattern, entryKey(e)).toBeDefined();
    }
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
    expect(DISCLOSURE.explain).toEqual([]);
    expect(noninterferent("explain", { read_id: "r", seq: 3 })).toEqual({ read_id: "r", seq: 3 });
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

describe("GV31: the kit bites", () => {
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
      await judge(() => sqliteBackend.open(), one, option, t, PLANTED);
      const keys = [...t.undeclared.keys()];
      for (const k of [
        "health planted_items",
        "health header:x-planted-items",
        "policy planted_items",
        "policy header:x-planted-items",
      ])
        expect(keys, k).toContain(k);
    });
});

describe("GV31: the option closes what it removes", () => {
  test("judged by the kept fields alone, the property fails without the option on each route the option changes, and holds with it", async () => {
    const kept = DISCLOSURES.filter((e) => e.under === "kept");
    const failing = async (option: boolean) => {
      const routes = new Set<string>();
      for (const c of WITNESSES) {
        const { diffs } = await runCase(() => sqliteBackend.open(), c, option);
        for (const d of diffs)
          if (declaredFor(d, true, kept) === undefined && d.when !== "seq-addressed")
            routes.add(d.route);
      }
      return [...routes].sort();
    };
    const without = await failing(false);
    // Every route whose fields the option removes, redacts or nulls, and that the witnesses reach.
    const changed = [
      ...new Set(
        DISCLOSURES.filter((e) => ["removed", "redacted", "nulled"].includes(e.under))
          .map((e) => e.route)
          .filter((r) => !Object.keys(UNEXERCISED).some((k) => k.startsWith(`${r} `))),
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

describe("GV31: noninterference over the served app", () => {
  forEachBackend((backend: Backend) => {
    // A run is some 230 calls on each of two logs; on Postgres every
    // statement is a round trip, so it runs a quarter as many (at least 4)
    // beside the witnesses.
    const runs = backend.name === "postgres" ? Math.max(4, Math.ceil(RUNS / 4)) : RUNS;
    test("report mode: every difference without the option is a declared field, and each removed field leaks without it", async () => {
      const t = tally();
      const name = `${backend.name} GV31 report`;
      for (const c of WITNESSES) await judge(() => backend.open(), c, false, t);
      await fc.assert(
        fc.asyncProperty(arbCase(CALLS), (c) => judge(() => backend.open(), c, false, t)),
        { numRuns: runs, seed: seedFor(name) },
      );
      const r = report(t, `report-${backend.name}`);
      console.info(`[GV31] ${backend.name} report mode: ${JSON.stringify(r, null, 2)}`);
      expect(r.undeclared, "differences outside the declared list").toEqual([]);
      // The option closes leaks that exist: each field it removes or redacts,
      // and each request kind it refuses, differed in some run (but the few
      // listed in UNEXERCISED, each with why the kit cannot reach it).
      for (const e of DISCLOSURES.filter((x) => x.under !== "kept")) {
        if (Object.hasOwn(UNEXERCISED, entryKey(e))) continue;
        expect(t.used.get(entryKey(e)) ?? 0, `${entryKey(e)} never differed`).toBeGreaterThan(0);
      }
      // Not vacuous: hidden operations of each kind ran.
      for (const k of ["write", "withheld", "paused", "regrant", "read", "offboard"] as const)
        expect(t.ran.get(k) ?? 0, `${k} never ran`).toBeGreaterThan(0);
    }, 900_000);

    test("under responses.noninterference the property holds: only kept fields differ, and no removed field is answered", async () => {
      const t = tally();
      const name = `${backend.name} GV31 noninterference`;
      for (const c of WITNESSES) await judge(() => backend.open(), c, true, t);
      expect([...t.undeclared.keys()], "the witnesses under the option").toEqual([]);
      await fc.assert(
        fc.asyncProperty(arbCase(CALLS), async (c) => {
          await judge(() => backend.open(), c, true, t);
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
    }, 900_000);
  });
});
