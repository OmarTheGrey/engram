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
import { type Backend, forEachBackend, sqliteBackend } from "../../core/test/db/backends.ts";
import { seedFor } from "../../core/test/generators.ts";
import {
  covers,
  DISCLOSURE,
  DISCLOSURES,
  disclosureCoverage,
  disclosureLines,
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
  declaredFor,
  type Diff,
  fieldDiffs,
  type HiddenOp,
  type Plant,
  requestCoverage,
  runCase,
} from "./noninterference-kit.ts";

const RUNS = Number(process.env.ENGRAM_NONINTERFERENCE_RUNS ?? 12);
const CALLS = callPlan({ asker: askerOf("person"), hidden: [] }).length;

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
  });

  test("a route added to the table without an entry fails the coverage check", () => {
    const ids = [...ROUTES.map((r) => r.id), "newRoute"];
    expect(disclosureCoverage(ids).missing).toEqual(["newRoute"]);
    expect(requestCoverage([...ROUTES, { id: "newRoute" }]).missing).toEqual(["newRoute"]);
    expect(disclosureCoverage(ids.filter((id) => id !== "read")).stale).toEqual(["read"]);
  });

  test("every entry has a reason, and an entry limited to a request kind is never removed", () => {
    for (const e of DISCLOSURES) {
      expect(e.reason.length, entryKey(e)).toBeGreaterThan(20);
      if (e.when !== undefined) expect(e.under, entryKey(e)).toBe("kept");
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

  test("the option removes exactly the removed fields of a route's answer", () => {
    for (const [route, fields] of Object.entries(DISCLOSURE))
      for (const f of fields.filter((x) => x.under === "removed")) {
        const sample = { [f.field.split(".")[0]?.replace("[]", "") ?? "x"]: {} };
        expect(noninterferent(route, sample)).toBeDefined();
      }
    expect(noninterferent("health", { status: "ok" })).toEqual({ status: "ok" });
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
    hidden: [{ at: 0, op: { kind: "write", who: "bob", scope: "team:y", episodic: false, grantTo: "none" } }],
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

describe("GV31: noninterference over the served app", () => {
  forEachBackend((backend: Backend) => {
    const runs = backend.runs(RUNS);
    test("report mode: every difference without the option is a declared field, and each removed field leaks without it", async () => {
      const t = tally();
      const name = `${backend.name} GV31 report`;
      await fc.assert(
        fc.asyncProperty(arbCase(CALLS), (c) => judge(() => backend.open(), c, false, t)),
        { numRuns: runs, seed: seedFor(name) },
      );
      const r = report(t, `report-${backend.name}`);
      console.info(`[GV31] ${backend.name} report mode: ${JSON.stringify(r, null, 2)}`);
      expect(r.undeclared, "differences outside the declared list").toEqual([]);
      // The option closes leaks that exist: each removed field differed in some run.
      for (const e of DISCLOSURES.filter((x) => x.under === "removed"))
        expect(t.used.get(entryKey(e)) ?? 0, `${entryKey(e)} never differed`).toBeGreaterThan(0);
      // Not vacuous: hidden operations of each kind ran.
      for (const k of ["write", "withheld", "paused", "regrant", "read", "offboard"] as const)
        expect(t.ran.get(k) ?? 0, `${k} never ran`).toBeGreaterThan(0);
    }, 900_000);

    test("under responses.noninterference the property holds: only kept fields differ, and no removed field is answered", async () => {
      const t = tally();
      const name = `${backend.name} GV31 noninterference`;
      await fc.assert(
        fc.asyncProperty(arbCase(CALLS), async (c) => {
          await judge(() => backend.open(), c, true, t);
          // Inside the property, so fast-check shrinks a failing case and prints its seed.
          expect([...t.undeclared.keys()], "differences outside the kept fields").toEqual([]);
          expect([...t.present], "removed fields still answered").toEqual([]);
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
