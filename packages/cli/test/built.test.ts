// The built form of the CLI (card GV59c, ADR 0075; scripts/bundle.ts,
// bin/built.mjs, bin/engram.mjs): it does what the source does, word for word
// but for ids and times; it is used only while every file it was made from is
// as it was; it holds nothing a person said; and what each start loads stays
// within a count (the source's too).
import { type ChildProcess, spawn } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { tempFolder } from "../../../scripts/test/temp.ts";
import { type Built, builtForm, DIST, FORMAT, type Output, REPO, sha256 } from "../bin/built.mjs";
import { type BuildResult, buildCli } from "../scripts/bundle.ts";
import { freshDatabase, postgresTarget } from "./postgres.ts";
import { countCli, envOf, type RunOptions, runCli, SOURCE } from "./processes.ts";

const dir = tempFolder("engram-built-");
/** A build of this test's own, beside the one the checkout uses and never in its place. */
const dist = join(DIST, `test-${process.pid}`);
let build: BuildResult;
let BUILT: string;

beforeAll(async () => {
  mkdirSync(dist, { recursive: true });
  build = await buildCli(dist);
  BUILT = join(build.folder, "start.mjs");
}, 120_000);
afterAll(() => {
  for (const d of [dir, dist])
    rmSync(d, { recursive: true, force: true, maxRetries: 40, retryDelay: 250 });
}, 60_000);

/** A project and a home of one form's own, the same in both. */
function place(name: string): RunOptions & { mem: string; db: string } {
  const root = join(dir, name);
  const home = join(root, "home");
  const cwd = join(home, "proj");
  const mem = join(root, "mem");
  for (const d of [cwd, mem, join(root, "log")]) mkdirSync(d, { recursive: true });
  writeFileSync(
    join(mem, "user_role.md"),
    "---\nname: role\ndescription: her role\ntype: user\n---\nDana leads the release.\n",
  );
  // Adoption reads a file's time.
  utimesSync(join(mem, "user_role.md"), 1_760_000_000, 1_760_000_000);
  return { home, cwd, mem, db: join(root, "log", "engram.db") };
}

/** What a run said, with what differs between any two runs of one program made alike: ids, times, durations, places. */
const alike = (text: string, name: string) =>
  text
    .replaceAll("\\\\", "\\")
    .replaceAll(join(dir, name), "<dir>")
    .replaceAll(join(dir, name).replaceAll("\\", "/"), "<dir>")
    .replaceAll(/[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}/g, "<id>")
    .replaceAll(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z/g, "<time>")
    .replaceAll(/\b\d+\.\d{4,}\b/g, "<score>")
    .replaceAll(/\b\d+(?:\.\d+)? ms\b/g, "<ms>")
    .replaceAll(
      /sha256:(?:[0-9a-f]{8}:)?[0-9a-f]{64}|\b[0-9a-f]{64}\b|[A-Za-z0-9+/]{43}=/g,
      "<hash>",
    )
    .replaceAll(/egk_[A-Za-z0-9_-]+|\bkey [0-9a-f]{12}\b/g, "<key>");

const bash = (command: string, cwd: string) =>
  JSON.stringify({
    hook_event_name: "PreToolUse",
    tool_name: "Bash",
    tool_input: { command },
    cwd,
  });

describe("the built form against the source", () => {
  it("says the same, in the same order, with the same exit codes, over one life of a log", async () => {
    const forms = [
      { name: "source", entry: SOURCE },
      { name: "built", entry: BUILT },
    ].map((f) => ({ ...f, p: place(f.name) }));
    const steps: ((p: ReturnType<typeof place>) => { args: string[]; input?: string })[] = [
      () => ({ args: [] }),
      () => ({ args: ["--help"] }),
      () => ({ args: ["help", "guard"] }),
      () => ({ args: ["key", "--help"] }),
      () => ({ args: ["raed"] }),
      () => ({ args: ["read", "--rot", "x"] }),
      () => ({ args: ["read", "--root", "nowhere", "--owner", "dana"] }),
      () => ({ args: ["policy"] }),
      () => ({ args: ["policy", "--policy", "strict", "--json"] }),
      (p) => ({ args: ["read", "release", "--owner", "dana", "--root", p.mem, "--db", p.db] }),
      (p) => ({
        args: [
          ...["write", "--owner", "dana", "--root", p.mem, "--db", p.db],
          ...["--content", "The release freeze begins on Friday."],
        ],
      }),
      (p) => ({
        args: ["guard", "when is the freeze", "--as", "person:dana", "--db", p.db, "--json"],
      }),
      (p) => ({ args: ["scopes", "--as", "person:dana", "--db", p.db] }),
      (p) => ({ args: ["events", "--as", "person:dana", "--db", p.db] }),
      (p) => ({ args: ["lint", "--scope", "person:dana", "--as", "person:dana", "--db", p.db] }),
      (p) => ({ args: ["twin", "profile", "--as", "person:dana", "--db", p.db] }),
      (p) => ({ args: ["log", "verify", "--db", p.db] }),
      (p) => ({ args: ["export", "--as", "person:dana", "--db", p.db] }),
      (p) => ({
        args: [
          ...["key", "create", "--keys", join(p.home, "keys.json"), "--as", "person:dana"],
          ...["--source", "model", "--expires", "2036-01-01T00:00:00Z"],
        ],
      }),
      (p) => ({ args: ["discover", "--home", p.home, "--project", p.cwd] }),
      (p) => ({
        args: ["hook", "claude-code", "--root", p.mem, "--db", p.db],
        input: bash("ls src && git status", p.cwd),
      }),
      (p) => ({
        args: ["hook", "claude-code", "--root", p.mem, "--db", p.db],
        input: bash(`cat ${p.mem.replaceAll("\\", "/")}/user_role.md`, p.cwd),
      }),
      (p) => ({ args: ["hook", "codex", "--root", p.mem, "--db", p.db], input: "no call" }),
      () => ({ args: ["hook", "codex", "--nosuch"] }),
      (p) => ({ args: ["hook", "install", "claude-code", "--root", p.mem] }),
      (p) => ({ args: ["events", "--as", "agent:claude-code", "--db", p.db, "--json"] }),
    ];
    for (const step of steps) {
      const said = [];
      for (const { name, entry, p } of forms) {
        const { args, input = "" } = step(p);
        const r = await runCli(entry, args, { ...p, input });
        said.push({
          args: args[0],
          code: r.code,
          out: alike(r.out, name),
          err: alike(r.err, name),
        });
      }
      expect(said[1]).toEqual(said[0]);
    }
    // The steps did what they are named for: the last shows the block the hook recorded.
    const last = await runCli(
      BUILT,
      ["events", "--as", "agent:claude-code", "--db", forms[1]?.p.db as string],
      forms[1]?.p as RunOptions,
    );
    expect(last.out).toContain("engram/bypass/store-path");
  }, 300_000);

  it("serves the same HTTP answers and the same MCP tools and answers", async () => {
    const p = place("serving");
    const at = { ...p, env: {} };
    await runCli(
      SOURCE,
      [
        "write",
        "--owner",
        "dana",
        "--root",
        p.mem,
        "--db",
        p.db,
        "--content",
        "The freeze begins on Friday.",
      ],
      at,
    );
    const answers: unknown[] = [];
    for (const entry of [SOURCE, BUILT]) {
      const child = spawn(process.execPath, [entry, "mcp", "--as", "person:dana", "--db", p.db], {
        cwd: p.cwd,
        env: envOf(at),
        windowsHide: true,
      });
      answers.push(await mcpTalk(child));
    }
    const [source, built] = answers.map((a) => alike(JSON.stringify(a), "serving"));
    expect(source).toContain("The freeze begins on Friday.");
    expect(built).toBe(source);

    const http: unknown[] = [];
    for (const entry of [SOURCE, BUILT]) {
      const child = spawn(
        process.execPath,
        [entry, "serve", "--insecure-loopback", "--port", "0", "--as", "person:dana", "--db", p.db],
        { cwd: p.cwd, env: envOf(at), windowsHide: true },
      );
      const url = await new Promise<string>((done, fail) => {
        let said = "";
        const look = (d: Buffer) => {
          said += d;
          const m = /http:\/\/127\.0\.0\.1:\d+/.exec(said);
          if (m !== null) done(m[0]);
        };
        child.stdout.on("data", look);
        child.stderr.on("data", look);
        child.on("exit", () => fail(new Error(said)));
      });
      const got = [];
      for (const path of ["/", "/api/v1/policy", "/api/v1/viewer", "/nothing"]) {
        const r = await fetch(`${url}${path}`);
        got.push([path, r.status, r.headers.get("content-type"), sha256(await r.text())]);
      }
      const ended = new Promise((done) => child.on("exit", done));
      child.removeAllListeners("exit").on("exit", () => undefined);
      child.kill("SIGKILL");
      await new Promise((done) =>
        child.exitCode === null && child.signalCode === null ? child.on("exit", done) : done(0),
      );
      void ended;
      rmSync(`${p.db}.lease`, { force: true });
      http.push(got);
    }
    expect(http[1]).toEqual(http[0]);
  }, 300_000);

  it("says the same on Postgres, whose worker is a file of its own", async (t) => {
    const target = postgresTarget();
    if (!("url" in target)) return t.skip(target.skip);
    const said = [];
    for (const [name, entry] of [
      ["pg-source", SOURCE],
      ["pg-built", BUILT],
    ] as const) {
      const p = place(name);
      const at = ["--owner", "dana", "--root", p.mem, "--db", freshDatabase(target.url, "built")];
      const wrote = await runCli(
        entry,
        ["write", ...at, "--content", "The freeze is on Friday."],
        p,
      );
      const read = await runCli(entry, ["read", "freeze", ...at], p);
      expect(read.out).toContain("The freeze is on Friday.");
      said.push(
        [wrote, read].map((r) => ({
          code: r.code,
          out: alike(r.out, name).replaceAll(/engram_built_\d+_\d+/g, "<database>"),
          err: r.err,
        })),
      );
    }
    expect(said[1]).toEqual(said[0]);
  }, 120_000);

  it("keeps the names of the source's error classes, which a reason may say", () => {
    const text = readdirSync(build.folder)
      .filter((f) => f.endsWith(".mjs"))
      .map((f) => readFileSync(join(build.folder, f), "utf8"))
      .join("\n");
    for (const name of ["GuardFailure", "BudgetSpent", "UnparseableUrl", "ExplainDeniedError"])
      expect(text.includes(`${name}=class extends`), name).toBe(true);
  });

  it("keeps nothing a person said: neither the bundle nor its compiled code", async () => {
    const p = place("words");
    // Run as bin/engram.mjs runs it, with the cache on.
    const cache = join(dirname(BUILT), "cache");
    const start = join(dir, "start-cached.mjs");
    writeFileSync(
      start,
      `import { enableCompileCache } from "node:module";
enableCompileCache(${JSON.stringify(cache)});
process.argv.splice(1, 1, ${JSON.stringify(BUILT)});
await import(${JSON.stringify(`file:///${BUILT.replaceAll("\\", "/").replace(/^\//, "")}`)});
`,
    );
    const words = "quixotic marmalade";
    const at = ["--owner", "dana", "--root", p.mem, "--db", p.db];
    expect(
      (await runCli(start, ["write", ...at, "--content", `Dana likes ${words}.`], p)).code,
    ).toBe(0);
    const read = await runCli(start, ["read", "marmalade", ...at], p);
    expect(read.out).toContain(words);
    const files = readdirSync(dist, { recursive: true, withFileTypes: true }).filter((f) =>
      f.isFile(),
    );
    expect(files.some((f) => f.parentPath.includes("cache"))).toBe(true);
    for (const f of files) {
      const bytes = readFileSync(join(f.parentPath, f.name));
      for (const word of words.split(" "))
        for (const spelling of [Buffer.from(word), Buffer.from(word, "utf16le")])
          expect(bytes.includes(spelling), f.name).toBe(false);
    }
  }, 120_000);
});

/** Initialises an MCP server over stdio, lists its tools and reads once. */
async function mcpTalk(child: ChildProcess): Promise<unknown> {
  const got: Record<string, unknown>[] = [];
  let buffered = "";
  const send = (m: object) => child.stdin?.write(`${JSON.stringify({ jsonrpc: "2.0", ...m })}\n`);
  await new Promise<void>((done, fail) => {
    child.stdout?.setEncoding("utf8").on("data", (d: string) => {
      buffered += d;
      const lines = buffered.split("\n");
      buffered = lines.pop() as string;
      for (const line of lines) {
        const m = JSON.parse(line) as Record<string, unknown>;
        got.push(m);
        if (m.id === 1) {
          send({ method: "notifications/initialized" });
          send({ id: 2, method: "tools/list" });
        }
        if (m.id === 2)
          send({
            id: 3,
            method: "tools/call",
            params: { name: "memory_read", arguments: { query: "freeze" } },
          });
        if (m.id === 3) done();
      }
    });
    child.on("exit", () => fail(new Error("engram mcp ended")));
    const clientInfo = { name: "test", version: "0" };
    send({
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo },
    });
  });
  const ended = new Promise((done) => child.on("close", done));
  child.stdin?.end();
  await ended;
  return got;
}

describe("whether the built form may be used", () => {
  /** A dist of a few files that are not the CLI's. */
  function made(name: string) {
    const at = join(dir, name);
    const src = join(at, "src");
    mkdirSync(join(at, "dist", "b0"), { recursive: true });
    mkdirSync(src);
    const outputs = ["start.mjs", "rest.mjs"].map((f): Output => {
      writeFileSync(join(at, "dist", "b0", f), f);
      return [f, f.length, sha256(f)];
    });
    const files = ["hook.ts", "rest.ts"].map((f) => join(src, f));
    for (const f of files) writeFileSync(f, `// ${f}\n`);
    const built: Built = {
      format: FORMAT,
      folder: "b0",
      entry: "start.mjs",
      inputs: files.map((f) => [
        relative(REPO, f),
        statSync(f).size,
        statSync(f).mtimeMs,
        sha256(readFileSync(f)),
      ]),
      hook: [0],
      outputs,
      hookOutputs: [0],
    };
    const write = (b: unknown) =>
      writeFileSync(join(at, "dist", "built.json"), typeof b === "string" ? b : JSON.stringify(b));
    write(built);
    const [hook, rest] = files as [string, string];
    return { dist: join(at, "dist"), hook, rest, built, write };
  }

  it("is current while every file it was made from holds what was bundled, touched or not", () => {
    const m = made("current");
    expect(builtForm("all", m.dist)).toMatchObject({ state: "current" });
    expect(builtForm("all", m.dist)).toMatchObject({ touched: 0 });
    utimesSync(m.rest, 1, 1);
    expect(builtForm("all", m.dist)).toMatchObject({ state: "current", touched: 1 });
  });

  it("is stale when one is changed, by a byte or in length, or gone; the hook's part only by its own", () => {
    const m = made("stale");
    const was = readFileSync(m.rest, "utf8");
    writeFileSync(m.rest, was.replace("//", "/*"));
    utimesSync(m.rest, 5, 5);
    expect(builtForm("all", m.dist)).toMatchObject({
      state: "stale",
      why: expect.stringContaining("has changed"),
    });
    expect(builtForm("hook", m.dist)).toMatchObject({ state: "current" });
    writeFileSync(m.rest, `${was}x`);
    expect(builtForm("all", m.dist)).toMatchObject({ state: "stale" });
    rmSync(m.rest);
    expect(builtForm("all", m.dist)).toMatchObject({
      state: "stale",
      why: expect.stringContaining("is gone"),
    });
    writeFileSync(m.hook, "changed");
    expect(builtForm("hook", m.dist)).toMatchObject({ state: "stale" });
  });

  it("is stale when what says so cannot be believed, and absent when nothing was built", () => {
    const m = made("broken");
    expect(builtForm("all", join(dir, "none"))).toEqual({ state: "absent" });
    for (const b of [
      "",
      "{",
      "null",
      "[]",
      { ...m.built, format: 0 },
      { ...m.built, inputs: [] },
      { ...m.built, hook: [9] },
      { ...m.built, folder: "b1" },
      { ...m.built, outputs: [] },
      { ...m.built, hookOutputs: [] },
      { ...m.built, hookOutputs: [1] },
    ]) {
      m.write(b);
      expect(builtForm("hook", m.dist).state, JSON.stringify(b)).toBe("stale");
    }
  });

  it("starts the source when stale, absent or told to, saying so to nobody but a terminal", async () => {
    // A checkout of the launcher alone, with a source and a built form that say which they are.
    const root = join(dir, "checkout");
    const cli = join(root, "packages", "cli");
    mkdirSync(join(cli, "src"), { recursive: true });
    cpSync(join(REPO, "packages/cli/bin"), join(cli, "bin"), { recursive: true });
    cpSync(join(REPO, "packages/cli/src/main.ts"), join(cli, "src", "main.ts"));
    writeFileSync(join(root, "package.json"), '{"type":"module"}');
    const source = join(cli, "src", "start.ts");
    writeFileSync(source, 'const said: string = "source";\nconsole.log(said);\n');
    const o = { cwd: root, home: root };
    const says = async (entry: string, env = {}) =>
      runCli(join(cli, entry), ["read"], { ...o, env });
    expect(await says("bin/engram.mjs")).toEqual({ code: 0, out: "source\n", err: "" });
    mkdirSync(join(cli, "dist", "b0"), { recursive: true });
    const { size, mtimeMs } = statSync(source);
    const place = (text: string) => {
      writeFileSync(join(cli, "dist", "b0", "start.mjs"), text);
      writeFileSync(
        join(cli, "dist", "built.json"),
        JSON.stringify({
          format: FORMAT,
          folder: "b0",
          entry: "start.mjs",
          inputs: [["packages/cli/src/start.ts", size, mtimeMs, sha256(readFileSync(source))]],
          hook: [0],
          outputs: [["start.mjs", text.length, sha256(text)]],
          hookOutputs: [0],
        }),
      );
    };
    const built = 'globalThis[Symbol.for("engram.ran")] = "started";\nconsole.log("built");\n';
    // One that does not say it began, or cannot be loaded, is followed by the source.
    for (const text of ["", "import {x} from './none.mjs';", "(", 'throw new Error("x");']) {
      place(text);
      expect(await says("bin/engram.mjs"), text).toEqual({ code: 0, out: "source\n", err: "" });
    }
    place(`${built}throw new Error("late");`);
    expect(await says("bin/engram.mjs")).toMatchObject({ code: 1, out: "built\n" });
    place(built);
    expect(await says("bin/engram.mjs")).toEqual({ code: 0, out: "built\n", err: "" });
    expect(await says("src/main.ts")).toEqual({ code: 0, out: "built\n", err: "" });
    expect((await says("bin/engram.mjs", { ENGRAM_BUILT: "0" })).out).toBe("source\n");
    writeFileSync(source, 'const said: string = "changed";\nconsole.log(said);\n');
    expect(await says("bin/engram.mjs")).toEqual({ code: 0, out: "changed\n", err: "" });
    expect((await says("src/main.ts")).out).toBe("changed\n");
  }, 60_000);

  it("names every source file it was made from, and what the hook alone needs", () => {
    const built = JSON.parse(readFileSync(join(dist, "built.json"), "utf8")) as Built;
    const paths = built.inputs.map(([path]) => path);
    for (const path of [
      "packages/cli/src/start.ts",
      "packages/core/src/plane.ts",
      "packages/core/src/db/postgres-worker.ts",
      "packages/core/package.json",
      "sdk/ts/src/index.ts",
      "node_modules/.pnpm/lock.yaml",
      "packages/cli/scripts/bundle.ts",
    ])
      expect(paths).toContain(path);
    const hook = built.hook.map((i) => paths[i]);
    expect(hook).toContain("packages/core/src/no-bypass.ts");
    expect(hook).toContain("packages/cli/src/hook-short.ts");
    expect(hook).not.toContain("packages/core/src/plane.ts");
  });
});

/** The most files a start may load, the source's and the built form's: what it is today and a few more. */
const BUDGETS: [string, string[], source: number, built: number][] = [
  ["the help", ["--help"], 14, 16],
  ["one command's help", ["guard", "--help"], 14, 16],
  ["a word that is no command", ["raed"], 14, 16],
  ["the policy", ["policy"], 900, 30],
];
const HOOK_BUDGET = { source: 24, built: 18 };

describe("what a start loads, counted", () => {
  const p = () => place("count");
  const counted = join(dir, "counted.jsonl");
  const over = (files: string[], most: number) => (files.length > most ? files : []);
  /** A start that loads `path` first, outside the checkout, whose state another test compares. */
  const startAfter = (path: string): string => {
    const planted = join(dir, "planted.ts");
    const at = (file: string) => JSON.stringify(pathToFileURL(file).href);
    writeFileSync(planted, `import ${at(join(REPO, path))};\nawait import(${at(SOURCE)});\n`);
    return planted;
  };

  it.each(BUDGETS)(
    "%s",
    async (_name, args, source, built) => {
      for (const [entry, most] of [
        [SOURCE, source],
        [BUILT, built],
      ] as const) {
        const r = await countCli(entry, args, p(), counted);
        expect(r.processes).toHaveLength(1);
        expect(over(r.processes[0]?.files ?? [], most)).toEqual([]);
        expect(r.processes[0]?.files.length).toBeGreaterThan(1);
      }
    },
    60_000,
  );

  it("a command that calls the plane loads neither a server, an exporter, a parser of mail nor a cipher", async () => {
    const at = p();
    const r = await countCli(
      SOURCE,
      ["guard", "freeze", "--as", "person:dana", "--db", at.db],
      at,
      counted,
    );
    expect(r.code).toBe(0);
    const files = r.processes[0]?.files ?? [];
    expect(files.length).toBeLessThan(900);
    expect(
      files.filter((f) =>
        /@opentelemetry|node-server|noble|age-encryption|postal-mime|ical|pi-tui|modelcontextprotocol|mem0ai/.test(
          f,
        ),
      ),
    ).toEqual([]);
    const b = await countCli(
      BUILT,
      ["guard", "freeze", "--as", "person:dana", "--db", at.db],
      at,
      counted,
    );
    expect(b.processes[0]?.files.length).toBeLessThan(30);
  }, 60_000);

  // Card GV59e2: what an agent waits for when its harness opens a session.
  it("a session of engram mcp, to its first guard, loads none of what a tool loads on use", async () => {
    const at = p();
    const input = [
      {
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-06-18",
          capabilities: {},
          clientInfo: { name: "count", version: "0" },
        },
      },
      { method: "notifications/initialized" },
      { id: 2, method: "tools/list" },
      {
        id: 3,
        method: "tools/call",
        params: { name: "memory_guard", arguments: { question: "the release freeze" } },
      },
    ]
      .map((m) => `${JSON.stringify({ jsonrpc: "2.0", ...m })}\n`)
      .join("");
    const args = ["mcp", "--as", "person:dana", "--db", at.db];
    const onUse = (files: string[]) =>
      files.filter((f) =>
        /packages\/(ingest|gateway)\/|cli\/src\/(doctor|discover|mcp-install|hook-install|ingest|gateway)\.ts|postal-mime|ical|noble|age-encryption|@opentelemetry|pi-tui|mem0ai/.test(
          f,
        ),
      );
    const r = await countCli(SOURCE, args, { ...at, input }, counted);
    expect(r).toMatchObject({ code: 0, err: "" });
    expect(r.out).toContain("engram:memory");
    expect(r.processes).toHaveLength(1);
    expect(onUse(r.processes[0]?.files ?? [])).toEqual([]);
    expect(r.processes[0]?.files.length).toBeLessThan(1_375);
    const b = await countCli(BUILT, args, { ...at, input }, counted);
    expect(b.out).toContain("engram:memory");
    expect(b.processes[0]?.files.length).toBeLessThan(34);
    // Planted: one tool's readers loaded at the start again.
    const bad = await countCli(
      startAfter("packages/cli/src/ingest.ts"),
      args,
      { ...at, input },
      counted,
    );
    expect(onUse(bad.processes[0]?.files ?? [])).not.toEqual([]);
  }, 120_000);

  // Every module of the terminal interface is loaded before it looks at its terminal, and
  // here it has none: what it loads is what a person waits for before the first screen.
  it("the terminal interface's first screen loads none of what a command loads on use", async () => {
    const at = p();
    const onUse = (files: string[]) =>
      files.filter((f) =>
        /packages\/(ingest|mcp\/src\/server|ui)\/?|modelcontextprotocol|postal-mime|ical|age-encryption|@opentelemetry|mem0ai/.test(
          f,
        ),
      );
    const r = await countCli(SOURCE, ["tui"], at, counted);
    expect(r).toMatchObject({ code: 2, out: "" });
    expect(r.err).toContain("is not a terminal");
    const files = r.processes[0]?.files ?? [];
    expect(files.some((f) => f.endsWith("src/tui/app.ts"))).toBe(true);
    expect(onUse(files)).toEqual([]);
    expect(files.length).toBeLessThan(1_030);
    const b = await countCli(BUILT, ["tui"], at, counted);
    expect(b.processes[0]?.files.length).toBeLessThan(34);
    // Planted: a tool's server loaded with the interface.
    const bad = await countCli(startAfter("packages/cli/src/ingest.ts"), ["tui"], at, counted);
    expect(onUse(bad.processes[0]?.files ?? [])).not.toEqual([]);
  }, 120_000);

  it("the hook: one process and a few files for a call that goes on, two processes for a block", async () => {
    const at = p();
    const args = ["hook", "claude-code", "--root", at.mem, "--db", at.db];
    for (const [entry, most] of [
      [SOURCE, HOOK_BUDGET.source],
      [BUILT, HOOK_BUDGET.built],
    ] as const) {
      for (const harness of ["claude-code", "codex"]) {
        const free = await countCli(
          entry,
          args.with(1, harness),
          { ...at, input: bash("ls src && pnpm test", at.cwd) },
          counted,
        );
        expect(free).toMatchObject({ code: 0, out: "", err: "" });
        expect(free.processes).toHaveLength(1);
        expect(over(free.processes[0]?.files ?? [], most)).toEqual([]);
      }
      const block = await countCli(
        entry,
        args,
        { ...at, input: bash(`cat ${at.mem.replaceAll("\\", "/")}/user_role.md`, at.cwd) },
        counted,
        2,
      );
      expect(block.out).toContain("engram/bypass/store-path");
      expect(block.processes).toHaveLength(2);
    }
  }, 120_000);

  it("is caught when the start loads the plane, or a call that goes on starts a second process", async () => {
    const at = p();
    const planted = await countCli(
      startAfter("packages/core/src/index.ts"),
      ["--help"],
      at,
      counted,
    );
    expect(over(planted.processes[0]?.files ?? [], 14)).not.toEqual([]);
    // A hook that may ask the disk of nothing sends every call to the full hook.
    const r = await countCli(
      SOURCE,
      [
        "hook",
        "claude-code",
        "--root",
        at.mem,
        "--protect",
        process.platform === "win32" ? "Q:\\x" : "/net/h/x",
      ],
      { ...at, input: bash("ls src", at.cwd) },
      counted,
    );
    expect(r).toMatchObject({ code: 0, out: "" });
    expect(r.processes).toHaveLength(2);
  }, 60_000);
});
