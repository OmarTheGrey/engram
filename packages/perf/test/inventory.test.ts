// Card GV59a's acceptance: the inventory holds everything the surfaces'
// sources define and nothing else. A command, a route, a tool, a page or a
// Plane method planted into the source the inventory reads (the registry,
// the route table, the CLI's tool registry, the console's page list, the
// Plane's interface), never into the inventory, is found to have no entry;
// one taken out of the source is found to be named and gone. The same holds
// of the surfaces read from their syntax trees.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { registerMcpTools } from "@engram/cli/mcp-tools";
import { REGISTRY } from "@engram/cli/registry";
import { actionFor, KEYS } from "@engram/cli/tui/keys";
import { ROUTES } from "@engram/server";
import { CONSOLE_PAGES } from "@engram/view";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { BUDGETS, INPUTS } from "../src/budgets.ts";
import { RUNNABLE_TASKS } from "../src/calls.ts";
import type { Problem } from "../src/entry.ts";
import { build, inventory, withWorkspace } from "../src/inventory.ts";
import { asJson, asText, filtered } from "../src/list.ts";
import { type Disk, disk, readSources } from "../src/sources.ts";
import { ALIASES, COMMANDS } from "../src/spec/commands.ts";
import { TASKS } from "../src/spec/processes.ts";
import { bytesOf } from "../src/spec/screens.ts";
import { NEEDS_STORE } from "../src/spec/stores.ts";
import { engram, fill, LOGS, namesIn, REPO, WORLD, type World } from "../src/world.ts";
import { removeWorlds, world } from "./world.ts";

const { entries, problems } = build(await readSources());
const ids = new Set(entries.map((e) => e.id));

/** The disk with one file's text changed: what a planted line in a source looks like to the scans. */
const planted = (path: string, change: (text: string) => string): Disk => ({
  ...disk,
  read: (p) => {
    if (p !== path) return disk.read(p);
    const text = disk.read(p);
    const changed = change(text);
    if (changed === text) throw new Error(`nothing was planted in ${path}`);
    return changed;
  },
});
/** What a build finds, but the answer left behind by an entry that is gone, which has a case of its own. */
const found = async (files?: Disk): Promise<readonly Problem[]> =>
  build(await readSources(files)).problems.filter((p) => !p.name.endsWith("'s answer"));
/** Puts `value` into a source's own list while `during` runs. */
async function pushed<T>(list: readonly T[], value: T, during: () => Promise<void>): Promise<void> {
  const open = list as T[];
  open.push(value);
  try {
    await during();
  } finally {
    open.splice(open.indexOf(value), 1);
  }
}
/** Takes the first of a source's own list that `is` out while `during` runs. */
async function removed<T, R>(
  list: readonly T[],
  is: (t: T) => boolean,
  during: () => Promise<R>,
): Promise<R> {
  const open = list as T[];
  const at = open.findIndex(is);
  const [value] = open.splice(at, 1);
  try {
    return await during();
  } finally {
    open.splice(at, 0, value as T);
  }
}

describe("the inventory holds everything the sources define, and nothing else", () => {
  it("has an entry for every one and no entry that names nothing", async () => {
    expect(problems).toEqual([]);
    expect((await inventory()).length).toBe(entries.length);
  });

  it("gives every entry one id, a class of the card's table, inputs that are said and a way to run it", () => {
    expect(ids.size).toBe(entries.length);
    for (const e of entries) {
      expect(Object.keys(BUDGETS), e.id).toContain(e.class);
      for (const i of e.inputs) expect(Object.keys(INPUTS), e.id).toContain(i);
      expect(existsSync(join(REPO, e.source)), `${e.id}: ${e.source}`).toBe(true);
      if (e.run.by === "none") expect(e.run.why.length, e.id).toBeGreaterThan(20);
      for (const name of namesIn([e.run, e.before, e.server, e.env]))
        expect(Object.keys(WORLD), `${e.id}: $${name}`).toContain(name);
    }
    // And the world makes nothing no example uses, but the key its environment names and the logs two tasks make.
    const used = new Set(
      entries.flatMap((e) => namesIn([e.run, e.before, e.server, e.env, LOGS[e.log]])),
    );
    expect(Object.keys(WORLD).filter((n) => !used.has(n))).toEqual([
      "operatorKey",
      "unseenDb",
      "olderDb",
    ]);
  });

  it("says of every entry that runs what a right answer is, and why when that is nothing", () => {
    for (const { id, run, answer } of entries) {
      const { empty, judged, ...held } = answer;
      if (run.by === "none") continue;
      const why = empty ?? judged;
      expect(Object.keys(held).length > 0 || (why ?? "").length > 7, id).toBe(true);
    }
  });

  it("holds every guard to a read event and an item at least, whatever asks it", () => {
    const guards = entries.filter(
      (e) =>
        e.run.by !== "none" &&
        (e.class === "guard" || /(^cli\/guard|\/memory_guard)(#|$)/.test(e.id)),
    );
    expect(guards.length).toBeGreaterThan(25);
    for (const { id, answer } of guards) {
      expect(answer.appends?.read ?? 0, id).toBeGreaterThan(0);
      const items =
        answer.counts?.[1] ??
        (/items\? returned|items returned|item/.test(answer.says ?? "") ? 1 : 0);
      expect(items, id).toBeGreaterThan(0);
    }
  });

  it("gives an entry of a server or a session its whole line, and the key its actor needs", () => {
    for (const e of entries) {
      if (e.run.by === "request") expect(e.server, e.id).not.toBeNull();
      if (e.run.by === "mcp") expect(e.run.argv.length > 0 || e.server !== null, e.id).toBe(true);
      if (
        e.run.by === "request" &&
        /^(keys|jwt)$/.test(e.server?.name ?? "") &&
        e.name.includes(" /")
      )
        expect(e.run.headers?.authorization, e.id).toMatch(/^Bearer \$/);
    }
    const viewAs = entries.find((e) => e.id === "http/POST /guard/view-as");
    expect(viewAs?.server?.argv).toContain("--keys");
  });

  it("measures whatever opens a log at every size and on both backends, whatever it is expected to grow with", () => {
    const pause = entries.find((e) => e.id === "http/POST /pause");
    expect(pause?.inputs).not.toContain("items");
    expect(pause).toMatchObject({
      sizes: ["small", "middle", "large"],
      backends: ["sqlite", "postgres"],
      stores: ["none", "files"],
    });
    expect(entries.find((e) => e.id === "cli/--help")).toMatchObject({ sizes: [], backends: [] });
    expect(entries.find((e) => e.id === "cli/erase#reclaim")?.backends).toEqual(["sqlite"]);
    expect(entries.find((e) => e.id === "cli/export")?.stores).toEqual(["none"]);
    // A write is refused with no store; test/run.test.ts holds the whole set to it.
    expect(entries.find((e) => e.id === "plane/write")?.stores).toEqual(["files"]);
    for (const name of NEEDS_STORE)
      expect(
        ["cli", "http", "mcp", "pi", "task", "tui", "console"].some((surface) =>
          ids.has(`${surface}/${name}`),
        ),
        name,
      ).toBe(true);
  });

  it("names both frozen products' entries and none of Govern's", () => {
    const frozen = (id: string) => entries.find((e) => e.id === id)?.frozen;
    expect(frozen("cli/twin ask")).toBe("twin");
    expect(frozen("http/POST /procedures")).toBe("distill");
    expect(frozen("mcp/agent/memory_distill")).toBe("distill");
    expect(frozen("console/page consent")).toBe("twin");
    // The register lists /items for the page that wrote with it; the write is Govern's.
    for (const id of ["http/POST /items", "cli/guard", "cli/twin disclosures", "plane/write"])
      expect(frozen(id), id).toBeNull();
  });
});

describe("a planted thing with no entry is found", () => {
  it("a command", () =>
    pushed(
      REGISTRY,
      { ...(REGISTRY[0] as never as (typeof REGISTRY)[0]), name: "planted" },
      async () => {
        expect(await found()).toContainEqual({ surface: "cli", name: "planted", what: "no entry" });
        await expect(inventory()).rejects.toThrow(/cli: planted has no entry/);
      },
    ));

  it("a command that runs until it is stopped, in both its places", () =>
    pushed(
      REGISTRY,
      {
        ...(REGISTRY[0] as never as (typeof REGISTRY)[0]),
        name: "planted",
        writes: () => "process",
      },
      async () => {
        expect((await found()).filter((p) => p.name === "planted").map((p) => p.surface)).toEqual([
          "cli",
          "process",
        ]);
      },
    ));

  it("a route", () =>
    pushed(
      ROUTES,
      { ...(ROUTES[0] as (typeof ROUTES)[0]), id: "planted", path: "/planted" },
      async () => {
        expect(await found()).toEqual([
          { surface: "http", name: "POST /planted", what: "no entry" },
        ]);
      },
    ));

  it("a tool", async () => {
    const remove = registerMcpTools({
      name: "planted_tool",
      title: "Planted",
      description: "Planted.",
      parameters: { type: "object", properties: {} } as never,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      toolset: "core",
      acts: "content",
      example: {},
      run: async () => ({ text: "" }),
    });
    try {
      expect(await found()).toEqual([{ surface: "mcp", name: "planted_tool", what: "no entry" }]);
    } finally {
      remove();
    }
  });

  it("a page", () =>
    pushed(
      CONSOLE_PAGES,
      { ...(CONSOLE_PAGES[0] as (typeof CONSOLE_PAGES)[0]), id: "planted", hash: "#/planted" },
      async () => {
        expect(await found()).toEqual([{ surface: "console", name: "planted", what: "no entry" }]);
      },
    ));

  it("a Plane method", async () => {
    const files = planted("packages/core/src/plane.ts", (t) =>
      t.replace(
        "export interface Plane {",
        "export interface Plane {\n  planted(): Promise<void>;",
      ),
    );
    expect(await found(files)).toEqual([{ surface: "plane", name: "planted", what: "no entry" }]);
  });

  it("a screen of the key table", () =>
    pushed(
      KEYS,
      { action: "up", keys: ["up"], label: "up", description: "up", where: ["planted" as never] },
      async () => {
        expect(await found()).toEqual([{ surface: "tui", name: "planted", what: "no entry" }]);
      },
    ));

  it.each([
    [
      "a terminal button",
      "packages/cli/src/tui/screens/events.ts",
      (t: string) => t.replace('"button:policy-test"', '"button:planted"'),
      // Its file is one screen's, so it has its entry at once; the buttons of a file of several do not.
      [],
    ],
    [
      "a terminal button of a file of several screens",
      "packages/cli/src/tui/screens/data.ts",
      (t: string) => t.replaceAll('"button:checkpoint"', '"button:planted"'),
      [{ surface: "tui", name: "data.ts/button:planted", what: "no entry" }],
    ],
    [
      "a console control nothing tells apart",
      "packages/ui/src/Withheld.tsx",
      (t: string) =>
        `${t}\nexport const Planted = () => <button onClick={() => undefined}>x</button>;\n`,
      [{ surface: "console", name: "Withheld.tsx/button.click(Planted)", what: "no entry" }],
    ],
    [
      "a control of a console file with no page",
      "packages/ui/src/console/Time.tsx",
      (t: string) =>
        `${t}\nexport const P = () => <button data-testid="p" onClick={() => undefined} />;\n`,
      [{ surface: "console", name: "console/Time.tsx/p", what: "no entry" }],
    ],
    [
      "a handler of the server's app beside the route table",
      "packages/server/src/app.ts",
      (t: string) =>
        t.replace(
          "  app.notFound(",
          '  app.get("/planted", () => new Response());\n  app.notFound(',
        ),
      [{ surface: "http", name: 'serve get "/planted"', what: "no entry" }],
    ],
    [
      "middleware every request of the server runs through",
      "packages/server/src/app.ts",
      (t: string) =>
        t.replace("  app.notFound(", '  app.use("*", plantedGuard());\n  app.notFound('),
      [{ surface: "http", name: 'serve use "*" plantedGuard', what: "no entry" }],
    ],
    [
      "a step of opening a workspace",
      "packages/server/src/workspace.ts",
      (t: string) => t.replace("letGo();", "letGo();\n        plantedStep();"),
      [{ surface: "task", name: "plantedStep", what: "no entry" }],
    ],
    [
      "a process of the hook's own",
      "packages/cli/src/hook.ts",
      (t: string) =>
        t.replace(
          '  if (args[0] === "install")',
          '  if (args[0] === "planted") return 0;\n  if (args[0] === "install")',
        ),
      [{ surface: "hook", name: "planted", what: "no entry" }],
    ],
    [
      "work that repeats beside the calls",
      "packages/server/src/keys.ts",
      (t: string) =>
        `${t}\nexport function planted() {\n  setInterval(() => undefined, 1000);\n}\n`,
      [{ surface: "task", name: "server/src/keys.ts planted", what: "no entry" }],
    ],
    ...(
      [
        ["globalThis's interval", "globalThis.setInterval(() => undefined, 1000);"],
        ["a clock's own every", "clock.every(1000, () => undefined);"],
        ["a watch of a file", 'fs.watch("keys.json", () => undefined);'],
        ["a timeout that sets itself again", "setTimeout(planted, 1000);"],
      ] as const
    ).map(
      ([what, line]) =>
        [
          `work that repeats by ${what}`,
          "packages/server/src/keys.ts",
          (t: string) => `${t}\nexport function planted() {\n  ${line}\n}\n`,
          [{ surface: "task", name: "server/src/keys.ts planted", what: "no entry" }],
        ] as [string, string, (t: string) => string, Problem[]],
    ),
    [
      "an operation of the Adapter contract",
      "packages/core/src/adapter.ts",
      // The adapters do not have it yet, so nothing is missing: the case below plants it in one.
      (t: string) =>
        t.replace("export interface Adapter {", "export interface Adapter {\n  planted?(): void;"),
      [],
    ],
    [
      "a pi command",
      "packages/pi-package/src/voice.ts",
      (t: string) => `${t}\nexport const PLANTED_COMMAND = "engram-planted";\n`,
      [{ surface: "pi", name: "engram-planted", what: "no entry" }],
    ],
    [
      "a Makefile target that says nothing of itself",
      "Makefile",
      (t: string) => `${t}\nplanted:\n\ttrue\n`,
      [{ surface: "make", name: "planted", what: "no entry" }],
    ],
  ] as [string, string, (t: string) => string, Problem[]][])(
    "%s",
    async (_what, path, change, expected) => {
      expect(await found(planted(path, change))).toEqual(expected);
    },
  );

  it("an option of a command there is an entry for", () =>
    pushed(
      REGISTRY.filter((c) => c.name === "never"),
      REGISTRY[0] as (typeof REGISTRY)[0],
      async () => {
        const read = REGISTRY.find((c) => c.name === "guard") as unknown as {
          options: Record<string, unknown>;
        };
        const { options } = read;
        read.options = { ...options, planted: { type: "string" } };
        try {
          expect(await found()).toEqual([
            { surface: "cli", name: "guard --planted", what: "no entry" },
          ]);
        } finally {
          read.options = options;
        }
      },
    ));

  it("an entry with no answer said, and an answer whose entry is gone", async () => {
    const ropa = COMMANDS["audit ropa"] as (typeof COMMANDS)[string];
    const { "audit ropa": _gone, ...rest } = COMMANDS;
    const commands = {
      ...rest,
      "audit ropa": { ...ropa, variants: { planted: { run: ropa.run } } },
    };
    expect(build(await readSources(), { commands }).problems).toEqual([
      { surface: "cli", name: "audit ropa#planted", what: "no answer" },
    ]);
    const { problems } = await removed(
      ROUTES,
      (r) => r.path === "/diff",
      async () => build(await readSources()),
    );
    expect(problems).toContainEqual({
      surface: "http",
      name: "http/POST /diff's answer",
      what: "names nothing",
    });
  });

  it("an operation one adapter gives and no other", async () => {
    const files: Disk = {
      ...disk,
      read: (p) => {
        const t = disk.read(p);
        if (p === "packages/core/src/adapter.ts")
          return t.replace(
            "export interface Adapter {",
            "export interface Adapter {\n  planted?(): void;",
          );
        if (p === "packages/adapters/src/files/index.ts")
          return t.replace("    async list(scope) {", "    planted() {},\n    async list(scope) {");
        return t;
      },
    };
    expect(await found(files)).toEqual([
      { surface: "store", name: "files/planted", what: "no entry" },
    ]);
  });
});

describe("an entry whose thing is gone is found", () => {
  it("a command, with the tools and screens that cost what it does", () =>
    removed(
      REGISTRY,
      (c) => c.name === "discover",
      async () => {
        expect(await found()).toEqual([
          { surface: "cli", name: "discover", what: "names nothing" },
        ]);
      },
    ));
  it("a route", () =>
    removed(
      ROUTES,
      (r) => r.path === "/diff",
      async () => {
        expect(await found()).toEqual([
          { surface: "http", name: "POST /diff", what: "names nothing" },
        ]);
      },
    ));
  it("a page, with the controls that are on it", () =>
    removed(
      CONSOLE_PAGES,
      (p) => p.id === "latency",
      async () => {
        expect(await found()).toEqual([
          { surface: "console", name: "latency", what: "names nothing" },
          { surface: "console", name: "Latency.tsx/latency-stage", what: "no entry" },
        ]);
      },
    ));
  it("a Plane method", async () => {
    const files = planted("packages/core/src/plane.ts", (t) =>
      t.replace("  events(): MemoryEvent[];", ""),
    );
    expect(await found(files)).toEqual([
      { surface: "plane", name: "events", what: "names nothing" },
    ]);
  });
  it("a Makefile target", async () => {
    const files = planted("Makefile", (t) => t.replace("\nfault-workspace:", "\nfault-other:"));
    expect(await found(files)).toEqual([
      { surface: "make", name: "fault-workspace", what: "names nothing" },
    ]);
  });
  it("a stand-in that is no entry", async () => {
    const serve = COMMANDS.serve as (typeof COMMANDS)[string];
    const commands = {
      ...COMMANDS,
      serve: { ...serve, run: { by: "none" as const, why: "planted", standsIn: "process/none" } },
    };
    expect(build(await readSources(), { commands }).problems).toEqual([
      { surface: "cli", name: "serve", what: "stands in for nothing" },
    ]);
  });
});

describe("a command's other spellings", () => {
  let w: World;
  beforeAll(async () => {
    w = await world();
  }, 120_000);
  afterAll(removeWorlds);

  // The registry holds no spelling but the full name, so each word that begins one is run.
  const parts = [
    ...new Set(
      REGISTRY.flatMap((c) => {
        const words = c.name.split(" ");
        return words.slice(1).map((_w, i) => words.slice(0, i + 1).join(" "));
      }),
    ),
  ].filter((p) => !REGISTRY.some((c) => c.name === p));

  it.each(parts)("engram %s answers only as the inventory says it does", async (part) => {
    const first = REGISTRY.find((c) => c.name.startsWith(`${part} `)) as (typeof REGISTRY)[0];
    const r = await engram(w, fill(withWorkspace(first, part.split(" ")), w.values));
    if (ALIASES[part] === undefined) expect(r.code, r.out).toBe(2);
    else {
      const whole = (ALIASES[part] as string).split(" ");
      const same = await engram(w, fill(withWorkspace(first, whole), w.values));
      expect([r.code, r.out]).toEqual([0, same.out]);
    }
  });
});

describe("the terminal interface's entries, against its own router", () => {
  it("sends each key as a terminal does, and the key table gives it the entry's action", () => {
    for (const k of KEYS)
      for (const where of k.where)
        for (const key of k.keys)
          if (actionFor(bytesOf(key), where, false) !== k.action) {
            // The same key named twice on one screen is the first action's (surface's own keys).
            const first = KEYS.find((x) => x.where.includes(where) && x.keys.includes(key));
            expect(first?.action, `${where} ${key}`).not.toBe(k.action);
          }
  });

  it("groups its entries by action, one of each to rank at its worst screen", () => {
    const groups = new Set(entries.flatMap((e) => (e.run.by === "keys" ? [e.run.group] : [])));
    for (const g of ["redraw", "resize", "type", "wheel", "click", "open a screen", "down"])
      expect([...groups]).toContain(g);
    expect(groups.size).toBeLessThan(entries.filter((e) => e.surface === "tui").length / 5);
  });
});

describe("a control put before another moves no name", () => {
  it("in the console, whose controls without a test id are told apart by what is in them", async () => {
    const files = planted("packages/ui/src/Voice.tsx", (t) =>
      t.replace(
        "export function",
        "const First = () => <input onChange={() => {}} />;\nexport function",
      ),
    );
    const was = (await readSources()).controls.map((c) => c.name);
    const now = (await readSources(files)).controls.map((c) => c.name);
    expect(now.filter((n) => !was.includes(n))).toEqual(["Voice.tsx/input.change(First)"]);
    expect(was.filter((n) => !now.includes(n))).toEqual([]);
  });
});

describe("what the sources cannot say", () => {
  it("each task that is called has a way to run it, and there is none for a task that is gone", () => {
    const called = entries.filter((e) => e.surface === "task" && e.run.by === "call");
    expect(called.map((e) => e.name).sort()).toEqual([...RUNNABLE_TASKS].sort());
  });

  it("each task names something its file has", () => {
    for (const [name, t] of Object.entries(TASKS))
      expect(disk.read(t.at.source), `${name}: ${t.at.name} in ${t.at.source}`).toMatch(
        new RegExp(`\\b${t.at.name}\\b`),
      );
  });

  it("holds the card's budgets, and no other figure", () => {
    const card = readFileSync(join(REPO, "docs/tasks/GV59.md"), "utf8");
    const table = card.slice(card.indexOf("## The budgets"), card.indexOf("A budget that proves"));
    for (const [words, name, ms] of [
      ["10 ms median, 50 ms at the 99th percentile", "guard", [10, 50]],
      ["150 ms over Node's own start; 0.5 s at the very most", "hook", [500]],
      ["one page of results, cold, whole | 0.5 s", "command", [500]],
      ["any MCP tool, warm | 100 ms, and 0.5 s at the largest store", "served", [100]],
      ["to the first correct answer | 0.5 s", "start", [500]],
      ["each filter, sort or key press | 0.5 s; 200 ms; 50 ms", "console-first", [500]],
      ["each filter, sort or key press | 0.5 s; 200 ms; 50 ms", "console-page", [200]],
      ["each filter, sort or key press | 0.5 s; 200 ms; 50 ms", "console-key", [50]],
      ["first screen; each key press | 0.5 s; 50 ms", "tui-first", [500]],
      ["first screen; each key press | 0.5 s; 50 ms", "tui-key", [50]],
    ] as const) {
      expect(table).toContain(words);
      expect(Object.values(BUDGETS[name].limits), name).toEqual(ms);
    }
    for (const name of ["gateway", "whole", "developer"] as const)
      expect(BUDGETS[name].limits).toEqual({});
  });

  it("no other package imports what packages/cli exports for this one", () => {
    const { exports } = JSON.parse(readFileSync(join(REPO, "packages/cli/package.json"), "utf8"));
    const own = Object.keys(exports)
      .filter((k) => k !== ".")
      .map((k) => `@engram/cli/${k.slice(2)}`);
    expect(own.length).toBe(6);
    for (const p of readdirSync(join(REPO, "packages"))) {
      if (p === "perf" || !existsSync(join(REPO, "packages", p, "src"))) continue;
      for (const file of disk.list(`packages/${p}/src`))
        if (/\.(ts|tsx|mjs)$/.test(file))
          for (const name of own) expect(disk.read(file).includes(`"${name}"`), file).toBe(false);
    }
  });

  it("no product package depends on this one", () => {
    for (const p of readdirSync(join(REPO, "packages"))) {
      const file = join(REPO, "packages", p, "package.json");
      if (p === "perf" || !existsSync(file)) continue;
      expect(readFileSync(file, "utf8"), p).not.toContain("@engram/perf");
    }
  });
});

describe("the listing", () => {
  it("counts every entry once per surface and per class, and prints each", () => {
    const text = asText(entries);
    expect(text).toMatch(new RegExp(`^${entries.length} entries: `));
    for (const e of entries.slice(0, 50)) expect(text).toContain(`\n${e.id}\n`);
    const surfaces = [...text.matchAll(/^[\w-]+ +(\d+) {2}[a-z-]+ \d+/gm)].map((m) => Number(m[1]));
    expect(surfaces.reduce((a, b) => a + b, 0)).toBe(entries.length);
  });

  it("is narrowed by a surface, a class or an id, and refuses one there is not", () => {
    expect(filtered(entries, { surface: "hook" }).every((e) => e.surface === "hook")).toBe(true);
    expect(filtered(entries, { entry: "cli/read" })).toHaveLength(1);
    expect(() => filtered(entries, { surface: "nothing" })).toThrow(
      /no surface nothing: cli, hook/,
    );
    expect(() => filtered(entries, { entry: "cli/nothing" })).toThrow(/no entry cli\/nothing/);
  });

  it("is whole as JSON: what every class, input, size and name means goes with it", () => {
    const json = JSON.parse(JSON.stringify(asJson(entries)));
    expect(json.entries).toHaveLength(entries.length);
    expect(Object.keys(json)).toEqual(["budgets", "sizes", "inputs", "world", "entries"]);
  });
});
