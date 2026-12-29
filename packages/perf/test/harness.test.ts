// Card GV59b: the harness on a few entries of each surface, on the smallest
// world: each is run as a person or an agent runs it and answered rightly;
// a wrong answer is never a time; what cannot be had is said; and a run that
// was stopped and gone on with holds the cells of one that was not. The
// numbers themselves are looked at for being there, never for their size.
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Entry } from "../src/entry.ts";
import { build } from "../src/inventory.ts";
import { apart, type Bench, type Cell, detailOf } from "../src/run/bench.ts";
import { openRig, type Rig, run } from "../src/run/harness.ts";
import { cellOf, full, parts, placeOf, reduced } from "../src/run/plan.ts";
import { type CellRecord, parseSamples, type RefusedRecord } from "../src/run/samples.ts";
import { readSources } from "../src/sources.ts";
import { REPO } from "../src/world.ts";

const { entries } = build(await readSources());
const by = (id: string): Entry => {
  const e = entries.find((x) => x.id === id);
  if (e === undefined) throw new Error(`no entry ${id}`);
  return e;
};
/** A cell of three samples: enough to see that each is taken. */
const cell = (e: Entry, more: Partial<Cell> = {}): Cell => ({
  ...cellOf(e, placeOf(e, "small", "sqlite"), "reduced"),
  ...{ want: 3, least: 3, seconds: 0 },
  ...more,
});

const work = mkdtempSync(join(tmpdir(), "engram-perf-harness-"));
let rig: Rig;
beforeAll(async () => {
  rig = await openRig(join(work, "worlds"));
}, 60_000);
afterAll(async () => {
  await rig.close();
  await rm(work, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
});

let files = 0;
/** Runs cells into a file of their own and answers its records. */
async function records(cells: readonly Cell[], out = join(work, `${++files}.jsonl`)) {
  const options = { out, plan: "test", size: "small" as const, say: () => undefined };
  await run(rig, cells, entries, options);
  return parseSamples(readFileSync(out, "utf8")).slice(1) as (CellRecord | RefusedRecord)[];
}
const timed = async (e: Entry, more: Partial<Cell> = {}): Promise<CellRecord> => {
  const [r] = await records([cell(e, more)]);
  if (r?.record !== "cell") throw new Error(`${e.id}: ${JSON.stringify(r)}`);
  expect(r.samples_ms.every((ms) => ms > 0)).toBe(true);
  return r;
};
const windows = process.platform === "win32";
const chromium = existsSync((await import("playwright")).chromium.executablePath());
const built = existsSync(join(REPO, "packages/ui/dist/index.html"));

describe("each surface, as it is used", () => {
  it("a command: a process of its own, costed from outside, counted and profiled apart", async () => {
    const r = await timed(by("cli/guard"));
    expect(r.samples_ms).toHaveLength(3);
    expect(r.counts?.files_loaded).toBeGreaterThan(10);
    expect(r.counts?.statements).toBeGreaterThan(10);
    expect(r.missing?.rows_visited).toContain("node:sqlite gives no count");
    const { causes = {}, wall_ms = 0 } = r.breakdown ?? {};
    expect(Object.keys(causes)).toEqual(expect.arrayContaining(["Node's start", "module loading"]));
    // Of the built form too, whose functions are named as the source has them.
    expect(r.breakdown?.under.map((u) => u.at).join("\n")).toMatch(/packages\/\w+\/src\/\S+\.ts:/);
    const whole = Object.values(causes).reduce((a, b) => a + b, 0);
    expect(Math.abs(whole - wall_ms)).toBeLessThan(wall_ms / 10);
    if (windows) {
      expect(r.cost?.cpu_ms).toBeGreaterThan(1);
      expect(r.cost?.peak_bytes).toBeGreaterThan(1e7);
      expect(r.cost?.processes).toBeGreaterThanOrEqual(1);
    } else expect(r.missing?.cost).toContain("no meter");
  }, 120_000);

  it("a hook: every process of it is in its breakdown", async () => {
    // A blocked call is judged by a second process.
    const r = await timed(by("hook/claude-code#blocked"));
    if (windows) expect(r.cost?.processes).toBeGreaterThanOrEqual(3);
    expect(r.counts?.files_loaded).toBeGreaterThan(20);
  }, 120_000);

  it("routes of one server, those that use something up on the world as it was made", async () => {
    const all = await records([
      cell(by("http/POST /guard")),
      cell(by("http/POST /items")),
      cell(by("http/POST /approvals/approve")),
      cell(by("http/POST /promote")),
      cell(by("http/gateway post CHAT_PATH")),
    ]);
    expect(all.map((r) => (r.record === "cell" ? r.samples_ms.length : r))).toEqual([
      3, 3, 3, 3, 3,
    ]);
    const [guard, , approve] = all as CellRecord[];
    expect(guard?.cold_ms).toHaveLength(1);
    expect(guard?.counts?.files_loaded).toBe(0);
    expect(guard?.counts?.statements).toBeGreaterThan(5);
    expect(guard?.cost?.sent_bytes).toBeGreaterThan(100);
    expect(approve?.note).toContain("as it was made");
    expect((all.at(-1) as CellRecord).direct_ms).toHaveLength(20);
  }, 180_000);

  it("tools over a pipe, over HTTP and over a server", async () => {
    const all = await records(
      ["mcp/agent/memory_guard", "mcp/http/memory_guard", "mcp/over a server/memory_guard"].map(
        (id) => cell(by(id), { detail: id.startsWith("mcp/agent") }),
      ),
    );
    expect(all.map((r) => (r.record === "cell" ? r.samples_ms.length : r))).toEqual([3, 3, 3]);
  }, 180_000);

  it("a call in a process, warm and used up", async () => {
    expect((await timed(by("plane/guard"))).counts?.statements).toBeGreaterThan(5);
    expect((await timed(by("plane/promote"), { want: 2, least: 2 })).samples_ms).toHaveLength(2);
  }, 120_000);

  it("a server and a session started and stopped", async () => {
    const start = await timed(by("process/serve#start"), { want: 1, least: 1 });
    expect(start.until).toContain("http/POST /guard");
    expect(start.breakdown?.causes["module loading"]).toBeGreaterThan(0);
    await timed(by("process/mcp#stop-busy"), { want: 1, least: 1 });
    await timed(by("process/serve#stop"), { want: 1, least: 1 });
  }, 180_000);

  it("a key of the terminal, on a terminal, beside one that only echoes", async () => {
    const r = await timed(by("tui/key home/down"));
    expect(r.direct_ms?.length).toBeGreaterThan(3);
    expect(r.settled_ms).toHaveLength(3);
  }, 180_000);

  it.skipIf(!chromium || !built)(
    "a page and a control of the console",
    async () => {
      const first = await timed(by("console/first overview"));
      expect(first.counts?.requests).toBeGreaterThan(1);
      expect(first.cost?.sent_bytes).toBeGreaterThan(1e4);
      await timed(by("console/page decisions"));
      await timed(by("console/control console/DataTable.tsx/*-filter*"));
    },
    180_000,
  );
});

describe("a counted run", () => {
  it("is beside others only when it opens no log, so that none waits for another's write", () => {
    const beside = (id: string) => apart(cell(by(id)));
    expect(beside("cli/--help")).toBe(true);
    for (const id of ["cli/events", "hook/claude-code", "plane/guard", "cli/log rebuild#full"])
      expect(beside(id), id).toBe(false);
  });

  it("is held to its entry as a timed one is: one answered wrongly counts nothing", async () => {
    const got = (text: string) => [
      { ms: 1, bytes: 1, status: 200, refused: false, got: { text, data: {} } },
    ];
    const host = (text: string) => ({
      ...{ pids: [], tracked: [], ask: async () => got(text), close: async () => undefined },
    });
    const w = await rig.world("small", "sqlite");
    const right = { ...by("http/GET /health"), answer: { says: "well" } };
    const bench = { control: { ask: async () => ({}) } } as unknown as Bench;
    const look = (text: string) => {
      const taken = { until: "", samples_ms: [1] };
      return detailOf(bench, w, host(text), cell(right), taken).then(() => taken);
    };
    expect(await look("all well")).toHaveProperty("counts");
    await expect(look("all is lost")).rejects.toThrow("does not say /well/");
  });

  it("of a command that ends well with the wrong answer gives none, and says so", async () => {
    // Its first run seals what the second finds sealed already.
    const [r] = await records([
      cell({ ...by("cli/log seal"), fresh: false }, { want: 1, least: 1, detail: true }),
    ]);
    expect(r?.record).toBe("cell");
    expect((r as CellRecord).counts).toBeUndefined();
    expect((r as CellRecord).missing?.counts).toContain("the counted run failed");
  }, 120_000);
});

describe("an act that was refused is never a time, though the screen changed", () => {
  const nowhere = (id: string, more: Partial<Entry> = {}) => ({
    ...cell({ ...by(id), ...more }),
    store: "none" as const,
  });

  it("in the terminal: a key answered by a failure's mark", async () => {
    const [r] = await records([nowhere("tui/key review/approve")]);
    expect(r?.record, JSON.stringify(r)).toBe("refused");
    expect((r as RefusedRecord).why).toContain("needs --root");
    expect((await timed(by("tui/key review/approve"), { want: 1, least: 1 })).store).toBe("files");
  }, 180_000);

  it.skipIf(!chromium || !built)(
    "in the console: an answer of 4xx or 5xx, a deny, or a form's own refusal",
    async () => {
      const grant = by("console/control App.tsx/form.submit(grant-to)");
      if (grant.run.by !== "page") throw new Error("it is no page");
      const steps = (grant.run.steps ?? []).filter((s) => !s.selector.includes("grant-expires"));
      const all = await records([
        nowhere("console/control Queue.tsx/queue-approve"),
        nowhere("console/control App.tsx/form.submit(grant-to)", { run: { ...grant.run, steps } }),
      ]);
      expect(all.map((r) => r.record)).toEqual(["refused", "refused"]);
      const why = all.map((r) => (r as RefusedRecord).why);
      expect(why[0]).toContain("503");
      expect(why[1]).toMatch(/503|deny/);
      await timed(by("console/control Queue.tsx/queue-approve"), { want: 1, least: 1 });
      await timed(grant, { want: 1, least: 1 });
    },
    240_000,
  );
});

it("a second run over the same work folder is refused while one has it", async () => {
  await expect(openRig(join(work, "worlds"))).rejects.toThrow("another run");
});

describe("what is never a time", () => {
  const wrongly = (id: string, answer: Entry["answer"]): Entry => ({ ...by(id), answer });

  it("is an answer that is not the entry's, on any surface", async () => {
    const all = await records([
      cell(wrongly("cli/guard", { says: "no guard says this" })),
      cell(wrongly("http/POST /guard", { counts: ["items", 9999] })),
      cell(wrongly("http/POST /promote", { appends: { promote: 7 } })),
      cell(wrongly("plane/guard", { says: "no guard says this" })),
      cell(wrongly("mcp/agent/memory_guard", { says: "no guard says this" })),
      cell({ ...by("cli/events"), run: { by: "process", argv: ["events", "--no-such-flag"] } }),
      cell({ ...by("http/POST /read"), refused: true }),
    ]);
    expect(all.map((r) => r.record)).toEqual(Array(7).fill("refused"));
    const why = all.map((r) => (r as RefusedRecord).why).join("\n");
    expect(why).toContain("it does not say /no guard says this/");
    expect(why).toContain("not 9999 or more");
    expect(why).toContain("promote, not 7");
    expect(why).toContain("exit 2");
    expect(why).toContain("it was not refused");
    expect(all.some((r) => "samples_ms" in r)).toBe(false);
  }, 240_000);
});

describe("a run that was stopped", () => {
  it("has written every cell but those that still wait to be counted", async () => {
    // The first is counted beside others, so it waits for them; the rest have nothing to wait for.
    const cells = [
      cell(by("cli/--help"), { want: 1, least: 1 }),
      ...["http/POST /guard", "http/POST /promote", "plane/guard"].map((id) =>
        cell(by(id), { want: 1, least: 1, detail: false }),
      ),
    ];
    const out = join(work, "held.jsonl");
    const written: number[] = [];
    await run(rig, cells, entries, {
      ...{ out, plan: "test", size: "small" },
      // Said as each part ends: what a stop at that moment would leave.
      say: (s) => {
        if (s.startsWith("part ")) written.push(parseSamples(readFileSync(out, "utf8")).length - 1);
      },
    });
    expect(written).toEqual([0, 1, 2, 3]);
    expect(parseSamples(readFileSync(out, "utf8"))).toHaveLength(5);
  }, 120_000);

  it("goes on with what it has not done, and holds the same cells", async () => {
    const cells = ["http/POST /guard", "http/POST /items", "plane/guard", "http/POST /promote"].map(
      (id) => cell(by(id), { want: 1, least: 1, detail: false }),
    );
    const whole = await records(cells);
    const out = join(work, "stopped.jsonl");
    const options = { out, plan: "test", size: "small" as const, say: () => undefined };
    const first = await run(rig, cells, entries, { ...options, minutes: 0.00001 });
    expect(first.left).toBeGreaterThan(0);
    const second = await run(rig, cells, entries, options);
    expect(second.left).toBe(0);
    expect(first.done + second.done).toBe(cells.length);
    const resumed = parseSamples(readFileSync(out, "utf8")).slice(1) as CellRecord[];
    const shape = (r: CellRecord | RefusedRecord) => [
      r.key,
      r.record,
      "samples_ms" in r && r.samples_ms.length,
    ];
    expect(resumed.map(shape)).toEqual(whole.map(shape));
    expect((await run(rig, cells, entries, options)).done).toBe(0);
  }, 240_000);
});

describe("a plan", () => {
  it("has every Govern entry that can be run once on SQLite, and says each cell once", () => {
    const cells = reduced(entries, (_group, of) => of.slice(0, 1));
    expect(new Set(cells.map((c) => c.key)).size).toBe(cells.length);
    const ids = new Set(cells.map((c) => c.entry.id));
    for (const e of entries.filter((x) => x.frozen === null))
      if (!["none", "keys", "make"].includes(e.run.by)) expect(ids, e.id).toContain(e.id);
    for (const c of cells) if (c.entry.frozen !== null) expect(c.want, c.key).toBe(1);
  });

  it("puts every cell in one part, a part on one world and one host", () => {
    for (const cells of [reduced(entries, (_g, of) => of.slice(0, 1)), full(entries)]) {
      const all = parts(cells);
      expect(all.flatMap((p) => p.cells)).toHaveLength(cells.length);
      for (const p of all) {
        expect(p.cells.length).toBeLessThanOrEqual(20);
        if (p.kind === "one") expect(p.cells).toHaveLength(1);
        expect(new Set(p.cells.map((c) => c.entry.log)).size).toBe(1);
        expect(new Set(p.cells.map((c) => JSON.stringify(c.entry.server?.argv))).size).toBe(1);
      }
    }
  });
});
