// Card GV59b: what the speed table says of its samples, on made-up ones: a
// percentile is shown only from enough of them, a verdict claims no more than
// they show, a profile's time is put under the cause its functions are in,
// and a samples file goes on where a stopped run left it.
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { type decided, enough } from "../src/run/enough.ts";
import { cleaned, locked } from "../src/run/lock.ts";
import { breakdown, causeOf, type Frame, ofProcesses, type Profile } from "../src/run/profile.ts";
import { couldNot, failure, typed } from "../src/run/refusals.ts";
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

  it("leaves out what the profiler took to start, the time before its first sample", () => {
    const late = { ...profile([work, work]), endTime: 2500, timeDeltas: [500, 1000, 1000] };
    expect(breakdown(late).wall_ms).toBe(2);
    const b = ofProcesses(
      0,
      [{ born: 0, began: 10, ended: 12.5, pid: 1, ppid: 0, profile: late }],
      1,
    );
    expect(b.wall_ms).toBe(12);
    expect(Object.values(b.causes).reduce((x, y) => x + y)).toBe(12);
  });

  it("names the functions each cause was in, and no other cause's", () => {
    const load = f("load", "node:internal/modules/esm/loader");
    const scan = f("scan", `${REPO}/core/src/ingest.ts`);
    const b = breakdown({
      nodes: [
        { id: 1, callFrame: f("(root)"), children: [2, 4] },
        { id: 2, callFrame: f("words", `${REPO}/cli/src/registry.ts`), children: [3] },
        { id: 3, callFrame: load },
        { id: 4, callFrame: scan },
      ],
      ...{ startTime: 0, endTime: 10_000, samples: [3, 4, 1], timeDeltas: [0, 7000, 3000] },
    });
    expect(b.causes).toEqual({ "module loading": 7, "Engram's other code": 3, waiting: 0 });
    expect(b.by?.["module loading"]?.map((x) => x.ms)).toEqual([7]);
    expect(b.by?.["module loading"]?.[0]?.at).toContain("registry.ts");
    expect(b.by?.["Engram's other code"]?.[0]?.at).toContain("ingest.ts");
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
  const header = { suite: "engram-speed", identity: { node: "v1", product: "a" } };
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
    const other = { ...header, identity: { node: "v1", product: "b" } };
    expect(() => openSamples(path, other)).toThrow("another product");
    expect(parseSamples(readFileSync(path, "utf8"))).toHaveLength(2);
  });

  it("is never made of a file that is something else's", () => {
    for (const [i, text] of [
      "notes of mine",
      '{"some":"json"}\n',
      '{"record":"header","suite":"another"}\n',
    ].entries()) {
      const path = join(dir, `theirs-${i}`);
      writeFileSync(path, text);
      expect(() => openSamples(path, header), text).toThrow("is no samples file");
      expect(readFileSync(path, "utf8")).toBe(text);
    }
  });

  it("takes a digest its header does not know, and refuses the next one that differs", () => {
    const path = join(dir, "more.jsonl");
    openSamples(path, header).add(cell("a"));
    const more = { ...header, identity: { ...header.identity, policies: "p1" } };
    const now = openSamples(path, more);
    expect(now.beyond).toEqual({ policies: "p1" });
    now.add({ ...cell("b"), beyond: now.beyond });
    expect(openSamples(path, more).done.size).toBe(2);
    const other = { ...header, identity: { ...header.identity, policies: "p2" } };
    expect(() => openSamples(path, other)).toThrow("another policies");
  });

  it("is refused when a line in its middle is no record", () => {
    expect(() => parseSamples('{"record":"header"}\nnot one\n{"record":"cell"}\n')).toThrow(
      "line 2",
    );
  });
});

describe("the work folder", () => {
  it("is one run's at a time, and a run that died does not keep it", () => {
    const at = join(dir, "work");
    const open = locked(at);
    expect(() => locked(at)).toThrow(`process ${process.pid}`);
    open();
    locked(at)();
    writeFileSync(join(at, "run.lock"), "999999999");
    locked(at)();
    expect(existsSync(join(at, "run.lock"))).toBe(false);
  });

  it("is removed when all in it is the harness's own, and else left as it is", () => {
    const at = join(dir, "engram-speed");
    const world = join(at, "0a7a0f6c925fc168");
    mkdirSync(join(world, "sqlite-middle"), { recursive: true });
    mkdirSync(join(world, "postgres"), { recursive: true });
    for (const name of ["scouted.json", "mine.txt"]) writeFileSync(join(world, name), "{}");
    expect(() => cleaned(at)).toThrow("mine.txt");
    expect(existsSync(join(world, "scouted.json"))).toBe(true);
    rmSync(join(world, "mine.txt"));
    const open = locked(at);
    expect(() => cleaned(at)).toThrow("process");
    open();
    cleaned(at);
    expect(existsSync(at)).toBe(false);
    expect(() => cleaned(at)).not.toThrow();
    expect(() => cleaned(join(dir, "another"))).toThrow("engram-speed");
  });
});

describe("a screen that shows a failure", () => {
  it("is one whose new lines have its mark or an exit that is not 0", () => {
    const was = " Approve   Reject\n \u2717 denied  one\n";
    expect(failure(was, was)).toBeUndefined();
    expect(failure(was, `${was} \u2717 the files store needs --root`)).toContain("needs --root");
    expect(failure(was, `${was}   exit 2  it did not start`)).toContain("exit 2");
    expect(failure(was, " Approve   exit 1 on deny or ask\n (exit 1) of the help")).toBeUndefined();
    // Cut by an overlay's edge it is the one that was there.
    expect(
      failure(`${was} \u2717 no store is open: give one`, " \u2717 no store is"),
    ).toBeUndefined();
    expect(failure(was, `${was} \u2717 in force  topic "salary"`)).toBeUndefined();
    // As a Windows console without the marks draws it.
    const plain = " Approve\n";
    expect(failure(plain, `${plain} x no change yet: type a grant`, undefined, "")).toContain(
      "no change yet",
    );
    // What the scout saw on the same screen is a hint of a key's.
    const hint = `${plain}  x retire   w withhold`;
    expect(failure(plain, hint, undefined, hint)).toBeUndefined();
    const lint = " ! 2 findings   exit 1  each one a lint event\n";
    expect(failure(lint, lint, undefined, "")).toBeUndefined();
    expect(failure(was, `${was} \u2713 allow   exit 0`)).toBeUndefined();
    // A key's hint is no mark, and what an entry says is right is no failure.
    expect(failure(was, `${was} a approve  x reject`)).toBeUndefined();
    expect(failure(was, `${was} \u2717 deny  no grant`, "deny {2}no grant")).toBeUndefined();
  });
});

it("a key that says it could not do its work did not", () => {
  for (const said of [
    "nothing is running here",
    "choose a key in the list first: down to it, then R",
    "Release: not offered on this line (it offers correct)",
  ])
    expect(couldNot(said), said).toBe(true);
  for (const said of ["cancelled: nothing ran", "follow off", "r runs it again"])
    expect(couldNot(said), said).toBe(false);
});

it("a key that a field took as a letter did nothing else", () => {
  const was = " > Query [ y          ]   at [ now ]\n  2 items";
  expect(typed(was, was.replace("[ y ", "[ yg"), "g")).toBe(true);
  expect(typed(was, was.replace("2 items", "2 g items"), "g")).toBe(false);
  expect(typed(was, " > Grants of [ y ]\n  1 grant", "g")).toBe(false);
  expect(typed(was, was.replace("[ y ", "[ y1"), "\u001b[A")).toBe(false);
});

it("two screens are alike when only their ids, times and counts differ", () => {
  const a = " engram  Home\n> [r] Read and explain\n  12 events, 0193ab00-0000-7000\n";
  expect(alike(a, a.replace("12", "845").replace("0193ab00", "0193ffff"))).toBe(true);
  // A terminal without the marks draws others in their place.
  expect(alike("  \u2713 allow\n \u25b8 write 4", "  + allow\n ~ write 4")).toBe(true);
  expect(alike(a, " engram  Read\n  nothing here\n  12 events")).toBe(false);
});
