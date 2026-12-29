// Card GV72, ADR 0079: every command and every MCP tool that takes an id or
// text, given text a database cannot take. This package's list holds a call of
// each that is answered (card GV59a), so a command or a tool added later is
// asked here too. Each argument of each call is spoilt in turn by half of a
// surrogate pair, U+0000 and U+FFFD, on two prepared worlds alike, one on
// SQLite and one on embedded Postgres. Held for every call: it ends as the
// other world's does, with an answer or a refusal of its own and never a
// database's error or a crash; and the next caller is answered.
//
// An argument that is a path, an address or a time is left out: no log is
// asked for it. A command is run whole each time, so by default each of its
// arguments takes one of the three, in turn; ENGRAM_HOSTILE_TEXT=all gives
// every argument all three (about eleven minutes).
import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { freshDatabase, postgresTarget } from "../../cli/test/postgres.ts";
import type { Entry, Json } from "../src/entry.ts";
import { build } from "../src/inventory.ts";
import { readSources } from "../src/sources.ts";
import { fill, prepareWorld, type World } from "../src/world.ts";
import { asker } from "./world.ts";

const target = postgresTarget();
const url = "url" in target ? target.url : undefined;
const { entries } = build(await readSources());

/** An error no surface words: a database's own, a language's, or a stack. */
const RAW =
  /unsupported Unicode|invalid byte sequence|invalid input syntax|malformed JSON|call stack|TypeError|RangeError|SqliteError|null character|\n\s+at \S+ \(/i;
const KINDS = ["\u0000", "\ud83d", "\ufffd"] as const;
const ALL = process.env.ENGRAM_HOSTILE_TEXT === "all";

/** Whether an argument is one a log is asked for: no path, address, time, number or switch. */
const isText = (w: World, v: unknown): v is string =>
  typeof v === "string" &&
  v !== "" &&
  !v.startsWith("--") &&
  !v.includes(w.dir) &&
  !/^[a-z]+:\/\//.test(v) &&
  !/^\d/.test(v) &&
  !/[\\/]\w+\.\w+$/.test(v);
type Path = (string | number)[];
const places = (w: World, v: unknown, at: Path = []): Path[] =>
  isText(w, v)
    ? [at]
    : v !== null && typeof v === "object"
      ? Object.entries(v).flatMap(([k, x]) =>
          places(w, x, [...at, Array.isArray(v) ? Number(k) : k]),
        )
      : [];
const spoil = (v: unknown, at: Path, odd: string): unknown => {
  const [k, ...rest] = at;
  if (k === undefined) return `${v}${odd}`;
  const out = Array.isArray(v) ? [...v] : { ...(v as object) };
  (out as Record<string | number, unknown>)[k] = spoil(
    (v as Record<string | number, unknown>)[k],
    rest,
    odd,
  );
  return out;
};

/** The words of a command, before its first flag: none of them is an argument. */
const wordsOf = (e: Entry) =>
  e.name
    .split("#", 1)[0]
    ?.split(" ")
    .filter((x) => !x.startsWith("--")).length ?? 1;
const commands = entries.filter(
  (e) =>
    e.surface === "cli" &&
    e.run.by === "process" &&
    // One path through each command: a variant differs by its flags alone.
    !e.id.includes("#") &&
    e.backends.includes("postgres") &&
    e.server === null,
);
const tools = entries.filter(
  (e) =>
    e.surface === "mcp" &&
    e.run.by === "mcp" &&
    e.run.method === "tools/call" &&
    e.run.transport === "stdio" &&
    e.run.profile === "agent" &&
    e.backends.includes("postgres") &&
    e.server === null,
);

describe.skipIf(url === undefined)("commands and tools given text no database takes", () => {
  const dir = mkdtempSync(join(tmpdir(), "engram-hostile-"));
  const worlds: World[] = [];
  const askers = [asker(), asker()];
  beforeAll(async () => {
    worlds.push(await prepareWorld(join(dir, "sqlite")));
    const at = Object.fromEntries(
      ["main", "plain", "shred", "erased", "unseen"].map((log) => [
        log,
        freshDatabase(url as string, log),
      ]),
    );
    worlds.push(await prepareWorld(join(dir, "postgres"), (log) => at[log]));
  }, 240_000);
  afterAll(async () => {
    for (const a of askers) await a.close();
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  });

  /** What each world answers when the entry's call is spoilt at its n-th place. */
  const asked = async (entry: Entry, n: number, odd: string) => {
    const out = [];
    for (const [i, w] of worlds.entries()) {
      const run = fill(entry.run, w.values) as Entry["run"];
      const given = argumentsOf(w, entry, run);
      const at = given.places[n];
      if (at === undefined) return undefined;
      const spoilt = { ...entry, run: given.with(spoil(given.value, at, odd)) } as Entry;
      // A tool may refuse an argument in the protocol's own words.
      const got = await (askers[i] as ReturnType<typeof asker>)
        .ask(w, spoilt)
        .catch((e: Error) => ({ text: e.message, code: -1, refused: true }));
      out.push({ code: got.code, refused: got.refused, text: got.text });
    }
    return out;
  };
  const argumentsOf = (w: World, entry: Entry, run: Entry["run"]) => {
    if (run.by === "process") {
      const words = wordsOf(entry);
      return {
        value: run.argv,
        places: places(w, run.argv).filter(([k]) => Number(k) >= words),
        with: (argv: unknown) => ({ ...run, argv: argv as string[] }),
      };
    }
    if (run.by !== "mcp") throw new Error(`${entry.id} is no command and no tool`);
    const params = run.params as { name: string; arguments: Json };
    return {
      value: params.arguments,
      places: places(w, params.arguments),
      with: (args: unknown) => ({ ...run, params: { ...params, arguments: args as Json } }),
    };
  };
  /** How many calls were spoilt, and whose turn it is among the three. */
  let spoilt = 0;
  let turn = 0;
  const holds = async (entry: Entry) => {
    for (let n = 0; ; n++) {
      const own = turn++ % KINDS.length;
      for (const [k, odd] of KINDS.entries()) {
        if (!ALL && entry.surface === "cli" && k !== own) continue;
        const got = await asked(entry, n, odd);
        if (got === undefined) return;
        spoilt++;
        const what = `${entry.id}, argument ${n}, kind ${k}`;
        for (const g of got)
          expect([what, g.text.slice(0, 600)]).toEqual([what, expect.not.stringMatching(RAW)]);
        const [one, two] = got.map((g) => [g.code, g.refused]);
        expect([what, two, got[1]?.text.slice(0, 600)]).toEqual([what, one, expect.anything()]);
      }
    }
  };

  it("has commands and tools to ask", () => {
    expect(commands.length).toBeGreaterThan(50);
    expect(tools.length).toBeGreaterThan(60);
    // The calls are told apart from the words, the switches and the paths around them.
    const w = worlds[0] as World;
    const written = commands.find((e) => e.id === "cli/write") as Entry;
    const { value, places: at } = argumentsOf(w, written, fill(written.run, w.values));
    const said = at.map(([k]) => (value as string[])[Number(k)]);
    expect(said).toContain("The build queue drains at noon on Sundays.");
    expect(said).not.toContain("write");
  });
  it.each(commands.map((e) => [e.id, e] as const))(
    "%s",
    async (_id, e) => {
      await holds(e);
    },
    120_000,
  );
  it.each(tools.map((e) => [e.id, e] as const))(
    "%s",
    async (_id, e) => {
      await holds(e);
    },
    120_000,
  );

  it("the next caller is answered, and both logs verify", async () => {
    expect(spoilt).toBeGreaterThan(200);
    for (const id of ["cli/read", "cli/guard", "cli/log verify"]) {
      const entry = entries.find((e) => e.id === id) as Entry;
      for (const [i, w] of worlds.entries()) {
        const got = await (askers[i] as ReturnType<typeof asker>).ask(w, entry);
        const exit = entry.run.by === "process" ? (entry.run.exit ?? 0) : 0;
        expect([id, got.code], got.text.slice(0, 600)).toEqual([id, exit]);
      }
    }
  }, 60_000);
});
