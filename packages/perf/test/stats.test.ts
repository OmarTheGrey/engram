// Card GV59b: what the speed table says of its samples, on made-up ones: a
// percentile is shown only from enough of them, a verdict claims no more than
// they show, a profile's time is put under the cause its functions are in,
// and a samples file goes on where a stopped run left it.
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { type decided, enough } from "../src/run/enough.ts";
import { breakdown, causeOf, type Frame, ofProcesses, type Profile } from "../src/run/profile.ts";
import { type CellRecord, cellKey, openSamples, parseSamples } from "../src/run/samples.ts";
import { timesText } from "../src/run/say.ts";
import { percentile, summary, verdict } from "../src/run/stats.ts";
import { alike } from "../src/run/terminal.ts";

const upTo = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

describe("percentiles", () => {
  it("are linear between the closest ranks, whatever the order", () => {
    expect(percentile([3, 1, 2], 0.5)).toBe(2);
    expect(percentile([4, 1, 3, 2], 0.5)).toBe(2.5);
    expect(percentile(upTo(101), 0.95)).toBe(96);
    expect(percentile([7], 0.99)).toBe(7);
    expect(() => percentile([], 0.5)).toThrow("no samples");
  });

  it("are withheld when no sample could lie past them, and the count is always there", () => {
    expect(summary([])).toBeUndefined();
    expect(summary([5, 9])).toEqual({ n: 2, worst: 9 });
    expect(summary([5, 9, 7])).toEqual({ n: 3, p50: 7, worst: 9 });
    expect(Object.keys(summary(upTo(19)) ?? {})).toEqual(["n", "p50", "worst"]);
    expect(Object.keys(summary(upTo(20)) ?? {})).toEqual(["n", "p50", "p95", "worst"]);
    expect(Object.keys(summary(upTo(99)) ?? {})).not.toContain("p99");
    expect(summary(upTo(100))?.p99).toBeCloseTo(99.01);
    expect(timesText([5, 9, 7])).toContain("3 samples (p95 needs 20, p99 needs 100)");
  });
});

describe("a verdict", () => {
  it("compares the percentile the budget names, when the samples have it", () => {
    expect(verdict("command", Array(20).fill(400))).toBe("within");
    // Two of twenty past the limit: the median is far below it, the 95th is not.
    expect(verdict("command", [...Array(18).fill(400), 900, 900])).toBe("over");
    expect(verdict("guard", [...Array(97).fill(5), 80, 80, 80])).toBe("over");
    expect(verdict("guard", Array(100).fill(12))).toBe("over");
  });

  it("is over by the median alone, and never within without the percentile", () => {
    expect(verdict("command", [600, 610, 620])).toBe("over");
    expect(verdict("command", [1, 1, 1])).toBe("undecided");
    expect(verdict("guard", Array(20).fill(5))).toBe("undecided");
    expect(verdict("served", [])).toBe("undecided");
    expect(verdict("whole", [9999])).toBe("no limit");
  });
});

describe("samples that will do", () => {
  const served = { entry: { class: "served" as const } };
  const taking = (cell: Parameters<typeof decided>[0], ms: number, want = 20) => {
    const taken: number[] = [];
    for (const _ of enough({ ...cell, want, least: want, seconds: 0 } as never, taken))
      taken.push(ms);
    return taken.length;
  };

  it("are all that were wanted while the limit is not decided", () => {
    expect(taking(served, 90)).toBe(20);
    expect(taking(served, 140)).toBe(20);
  });

  it("are three far past the limit or slow, and one of one that is both", () => {
    expect(taking(served, 160)).toBe(3);
    expect(taking({ entry: { class: "whole" } }, 6_000)).toBe(3);
    expect(taking(served, 9_000)).toBe(1);
  });

  it("are three at least of a cell that is given every one, however slow", () => {
    expect(taking({ ...served, exact: true }, 30_000)).toBe(3);
    expect(taking({ ...served, exact: true }, 400)).toBe(20);
  });
});

const REPO = "file:///C:/repo/packages";
const f = (functionName: string, url = "", lineNumber = 10): Frame => ({
  functionName,
  url,
  lineNumber,
});

describe("a cause", () => {
  it("is the outermost phase, whatever it calls", () => {
    const get = f("get");
    const sqlite = f("get", `${REPO}/core/src/db/sqlite.ts`);
    expect(causeOf([f("run", `${REPO}/cli/src/run.ts`), sqlite, get])).toBe("SQL");
    expect(causeOf([f("migrate", `${REPO}/core/src/db/migrate.ts`), sqlite, get])).toBe(
      "migrations",
    );
    expect(causeOf([f("retain", `${REPO}/core/src/plane/retention.ts`), sqlite])).toBe(
      "sweep, adoption and the store",
    );
  });

  it("else is the nearest work, a module's top level, or what is left", () => {
    const loader = f("load", "node:internal/modules/esm/loader");
    expect(causeOf([f("", `${REPO}/cli/src/run.ts`, 0), loader])).toBe("module loading");
    expect(causeOf([f("", `${REPO}/cli/src/run.ts`, 0), f("table")])).toBe(
      "modules' own top level",
    );
    expect(causeOf([f("run", `${REPO}/cli/src/run.ts`)])).toBe("Engram's other code");
    expect(causeOf([f("(idle)")])).toBe("waiting");
    expect(causeOf([f("(garbage collector)")])).toBe("garbage collection");
    expect(causeOf([f("(program)")])).toBe("the engine");
    expect(causeOf([])).toBe("waiting");
  });
});

/** A profile of one sample a millisecond, each in one function. */
function profile(leaves: readonly Frame[]): Profile {
  return {
    nodes: [
      { id: 1, callFrame: f("(root)"), children: leaves.map((_, i) => i + 2) },
      ...leaves.map((callFrame, i) => ({ id: i + 2, callFrame })),
    ],
    startTime: 0,
    endTime: leaves.length * 1000,
    samples: [...leaves.map((_, i) => i + 2), 1],
    timeDeltas: [0, ...leaves.map(() => 1000)],
  };
}
const idle = f("(idle)");
const work = f("run", `${REPO}/cli/src/run.ts`);

describe("a breakdown", () => {
  it("adds up to the profile's length", () => {
    const b = breakdown(profile([work, work, idle]));
    expect(b.wall_ms).toBe(3);
    expect(b.causes).toEqual({ "Engram's other code": 2, waiting: 1 });
    expect(Object.values(b.causes).reduce((x, y) => x + y)).toBe(b.wall_ms);
  });

  it("puts a child's own causes where its parent waited for it, its start among them", () => {
    const parent = { born: 100, began: 110, ended: 130, pid: 1, ppid: 0 };
    const child = { born: 112, began: 115, ended: 120, pid: 2, ppid: 1 };
    const b = ofProcesses(
      95,
      [
        { ...parent, profile: profile([...Array(10).fill(work), ...Array(10).fill(idle)]) },
        { ...child, profile: profile(Array(5).fill(work)) },
      ],
      1,
    );
    // 15 ms before the parent's first line and 3 before the child's; of the 10 it waited, 8 are the child's life.
    expect(b.causes).toEqual({ "Node's start": 18, "Engram's other code": 15, waiting: 2 });
    expect(b.wall_ms).toBe(35);
  });
});

const dir = mkdtempSync(join(tmpdir(), "engram-perf-samples-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("a samples file", () => {
  const header = { identity: { node: "v1", product: "a" } };
  const at = { size: "middle", backend: "sqlite", store: "files" } as const;
  const cell = (entry: string) =>
    ({
      record: "cell",
      key: cellKey(entry, at),
      entry,
      ...at,
      samples_ms: [1],
    }) as unknown as CellRecord;

  it("keeps what a stopped run finished, a torn last line aside", () => {
    const path = join(dir, "resumed.jsonl");
    const whole = join(dir, "whole.jsonl");
    const all = openSamples(whole, header);
    for (const e of ["a", "b", "c"]) all.add(cell(e));

    const first = openSamples(path, header);
    first.add(cell("a"));
    first.add({ record: "refused", key: cellKey("b", at), entry: "b", ...at, why: "x", took_s: 0 });
    appendFileSync(path, '{"record":"cell","key":"c | mid');
    // A run that goes on measures no cell again, and tries a refused one only when asked to.
    expect([...openSamples(path, header).done]).toEqual([cellKey("a", at), cellKey("b", at)]);
    // Another cell's repeat leaves this one's refusal where it is.
    expect([...openSamples(path, header, new Set([cellKey("c", at)])).done]).toHaveLength(2);
    const again = openSamples(path, header, new Set([cellKey("b", at)]));
    expect([...again.done]).toEqual([cellKey("a", at)]);
    for (const e of ["b", "c"]) again.add(cell(e));
    expect(readFileSync(path, "utf8")).toBe(readFileSync(whole, "utf8"));
  });

  it("refuses to go on under other code or on another machine, naming what differs", () => {
    const path = join(dir, "other.jsonl");
    openSamples(path, header).add(cell("a"));
    const other = { identity: { node: "v1", product: "b" } };
    expect(() => openSamples(path, other)).toThrow("another product");
    expect(parseSamples(readFileSync(path, "utf8"))).toHaveLength(2);
  });

  it("is refused when a line in its middle is no record", () => {
    expect(() => parseSamples('{"record":"header"}\nnot one\n{"record":"cell"}\n')).toThrow(
      "line 2",
    );
  });
});

it("two screens are alike when only their ids, times and counts differ", () => {
  const a = " engram  Home\n> [r] Read and explain\n  12 events, 0193ab00-0000-7000\n";
  expect(alike(a, a.replace("12", "845").replace("0193ab00", "0193ffff"))).toBe(true);
  // A terminal without the marks draws others in their place.
  expect(alike("  \u2713 allow\n \u25b8 write 4", "  + allow\n ~ write 4")).toBe(true);
  expect(alike(a, " engram  Read\n  nothing here\n  12 events")).toBe(false);
});
