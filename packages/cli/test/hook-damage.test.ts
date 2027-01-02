// The hook over a checkout that is damaged or being built (card GV59c's
// review): a read of the store is refused every time, by the built form, by
// the source behind it, by the process that watches, or by the launcher
// itself. A silent end lets a call go on, so silence must be the check's own
// answer and never what a failure leaves.
import { spawn } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { tempFolder } from "../../../scripts/test/temp.ts";
import { type Built, builtForm, REPO, sha256 } from "../bin/built.mjs";
import { type Made, makeCli, placeCli } from "../scripts/bundle.ts";
import { type Farm, farm, shareOut, verdict } from "./farm.ts";
import { runCli } from "./processes.ts";

const dir = tempFolder("engram-damage-");
const farms: Farm[] = [];
let made: Made;
/** The same build with one byte more, so another content and another folder. */
const other = (n: number): Made => ({
  files: made.files.map(([name, content]) =>
    name === "start.mjs" ? [name, `${content}//${n}\n`] : [name, content],
  ),
  built: {
    ...made.built,
    folder: `${n}`.padStart(16, "0"),
    outputs: made.built.outputs.map(([name, size, hash]) => {
      if (name !== "start.mjs") return [name, size, hash];
      const text = `${made.files.find(([f]) => f === name)?.[1]}//${n}\n`;
      return [name, Buffer.byteLength(text), sha256(text)];
    }),
  },
});

beforeAll(async () => {
  // Made for a folder as deep as the farms' own.
  made = await makeCli(join(dir, "0", "packages", "cli", "dist"));
  for (let i = 0; i < 4; i++) farms.push(farm(join(dir, String(i)), made));
}, 120_000);
afterAll(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 40, retryDelay: 250 });
}, 60_000);

const current = (f: Farm): Built => JSON.parse(readFileSync(join(f.dist, "built.json"), "utf8"));
/** Asks a farm's hook of a read of the store and expects its refusal. */
async function denied(f: Farm, what: string, entry?: string, env?: Record<string, string>) {
  expect(verdict(await f.blocked(entry, env)), what).toBe("deny");
}
/** Stops `write` at its `n`th call, having written half of it when `half`; what a killed build leaves. */
class Stopped extends Error {}
function stopping(n: number, half: boolean): typeof writeFileSync {
  let i = 0;
  return ((file: string, content: string | Uint8Array) => {
    if (i++ < n) return writeFileSync(file, content);
    if (half) writeFileSync(file, content.slice(0, content.length / 2));
    throw new Stopped();
  }) as typeof writeFileSync;
}

describe("a build stopped part way", () => {
  it("is answered as ever before it: the farm's hook refuses, built and from source", async () => {
    const [f] = farms as [Farm];
    // The form in dist is taken for current here.
    const r = await f.blocked();
    expect(r.out).toContain("(engram/bypass/store-path)");
    expect(verdict(await f.harmless())).toBe("goes on");
    await denied(f, "source", undefined, { ENGRAM_BUILT: "0" });
    expect(verdict(await f.harmless(undefined, { ENGRAM_BUILT: "0" }))).toBe("goes on");
  }, 60_000);

  it("at each of its writes, before it and in the middle, leaves the build before it whole", async () => {
    // Every file of the build, and dist/built.json after them.
    const stops = Array.from({ length: made.files.length + 1 }, (_, n) => n).flatMap((n) => [
      { n, half: false },
      { n, half: true },
    ]);
    await shareOut(farms, stops, async (f, { n, half }) => {
      const before = current(f);
      expect(() =>
        placeCli(f.dist, other(1_000 + 2 * n + Number(half)), stopping(n, half)),
      ).toThrow(Stopped);
      expect(current(f)).toEqual(before);
      // Judged by hand: the farm's own launcher judges its own dist.
      const folder = join(f.dist, before.folder);
      for (const [name, , hash] of before.outputs)
        expect(sha256(readFileSync(join(folder, name))), name).toBe(hash);
      await denied(f, `stopped at write ${n}${half ? ", half of it written" : ""}`);
    });
    for (const f of farms)
      for (const e of readdirSync(f.dist))
        if (e.startsWith(".tmp-")) rmSync(join(f.dist, e), { recursive: true });
  }, 300_000);

  it("and with no build before it, or killed as a process, the same", async () => {
    await shareOut(farms, [0, 1, 40, made.files.length], async (f, n) => {
      rmSync(join(f.dist, "built.json"));
      expect(() => placeCli(f.dist, other(2_000 + n), stopping(n, true))).toThrow(Stopped);
      expect(existsSync(join(f.dist, "built.json"))).toBe(false);
      await denied(f, `the first build, stopped at write ${n}`);
      placeCli(f.dist, made);
    });
    // A process that builds again and again, ended wherever it is.
    const script = join(dir, "build.ts");
    writeFileSync(
      script,
      `import { makeCli, placeCli } from ${JSON.stringify(pathToFileURL(join(REPO, "packages/cli/scripts/bundle.ts")).href)};
const dist = process.argv[2] as string;
const made = await makeCli(dist);
process.stdout.write("made");
for (let i = 0; ; i++) {
  const text = "//" + i;
  placeCli(dist, { files: [...made.files, ["more.txt", text]], built: { ...made.built, folder: String(i).padStart(16, "9") } });
}
`,
    );
    await shareOut(farms, [3, 20, 45, 80, 130, 200, 310, 450], async (f, ms) => {
      const child = spawn(process.execPath, [script, f.dist], { windowsHide: true });
      await new Promise((ready) => child.stdout.once("data", ready));
      await new Promise((later) => setTimeout(later, ms));
      const ended = new Promise((done) => child.on("close", done));
      child.kill("SIGKILL");
      await ended;
      const b = current(f);
      for (const [name, , hash] of b.outputs)
        expect(sha256(readFileSync(join(f.dist, b.folder, name))), `${ms} ms: ${name}`).toBe(hash);
      await denied(f, `killed after ${ms} ms`);
    });
  }, 300_000);

  it("on a full disk, or with nowhere to write, changes nothing and says why", async () => {
    const [f] = farms as [Farm];
    placeCli(f.dist, made);
    const before = current(f);
    const full = (() => {
      throw Object.assign(new Error("no space left on device"), { code: "ENOSPC" });
    }) as typeof writeFileSync;
    expect(() => placeCli(f.dist, other(3_000), full)).toThrow("no space left");
    expect(current(f)).toEqual(before);
    await denied(f, "a full disk");
    // A write that ends short and says nothing of it.
    const short = ((path: string, content: string | Uint8Array) =>
      writeFileSync(path, content.slice(0, 100))) as typeof writeFileSync;
    expect(() => placeCli(f.dist, other(3_001), short)).toThrow("not written whole");
    expect(current(f)).toEqual(before);
    await denied(f, "a write that ends short");
    const file = join(dir, "a-file");
    writeFileSync(file, "");
    expect(() => placeCli(join(file, "dist"), made)).toThrow();
  }, 60_000);
});

describe("a build beside running hooks", () => {
  it("never touches a file they may be loading, and is refused by none of them", async () => {
    const [a, b] = farms as [Farm, Farm];
    placeCli(a.dist, made);
    const live = join(a.dist, current(a).folder);
    const seen = () =>
      readdirSync(live)
        .filter((n) => n !== "cache")
        .map((n) => [n, statSync(join(live, n)).mtimeMs, statSync(join(live, n)).ino]);
    const was = seen();
    for (let i = 0; i < 3; i++) placeCli(a.dist, made);
    expect(seen()).toEqual(was);

    // Two thirds of the builds are of another content, one of the same.
    let stop = false;
    const building = (async () => {
      let n = 0;
      while (!stop) {
        placeCli(b.dist, n % 3 === 0 ? made : other(4_000 + n));
        n++;
        await new Promise((next) => setTimeout(next, 5));
      }
      return n;
    })();
    for (let i = 0; i < 6; i++)
      await Promise.all(Array.from({ length: 5 }, (_, j) => denied(b, `hook ${i}.${j}`)));
    stop = true;
    expect(await building).toBeGreaterThan(5);
  }, 120_000);

  it("keeps the build it replaces, however old, with the five newest", () => {
    const [, f] = farms as [Farm, Farm];
    placeCli(f.dist, made);
    utimesSync(join(f.dist, current(f).folder), 1, 1);
    for (let n = 0; n < 7; n++) placeCli(f.dist, other(5_000 + n));
    const builds = () => readdirSync(f.dist).filter((n) => /^[0-9a-f]{16}/.test(n));
    expect(builds()).not.toContain(made.built.folder);
    expect(builds()).toHaveLength(7);
    placeCli(f.dist, made);
    utimesSync(join(f.dist, made.built.folder), 1, 1);
    placeCli(f.dist, other(5_100));
    expect(builds()).toContain(made.built.folder);
    expect(existsSync(join(f.dist, made.built.folder, "start.mjs"))).toBe(true);
  });

  it("mends a damaged build in another folder, and forgets what stopped ones left an hour ago", () => {
    const [f] = farms as [Farm];
    // A process ended while it removed an old build may have left a part of this one.
    rmSync(f.dist, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
    placeCli(f.dist, made);
    const { folder } = current(f);
    expect(folder).toBe(made.built.folder);
    writeFileSync(join(f.dist, folder, "start.mjs"), "");
    const left = join(f.dist, ".tmp-left");
    const young = join(f.dist, ".tmp-young");
    for (const d of [left, young]) mkdirSync(d);
    utimesSync(left, 1, 1);
    placeCli(f.dist, made);
    expect(current(f).folder).toBe(`${folder}-1`);
    expect(statSync(join(f.dist, folder, "start.mjs")).size).toBe(0);
    expect([existsSync(left), existsSync(young)]).toEqual([false, true]);
    rmSync(join(f.dist, folder), { recursive: true });
    rmSync(young, { recursive: true });
    placeCli(f.dist, made);
    expect(current(f).folder).toBe(folder);
  });
});

describe("a damaged file of the build", () => {
  it.each(["found by its size or its hash", "that dist/built.json says is right"])(
    "%s: empty or cut short, any one of them, the hook refuses",
    async (how) => {
      const cases = made.built.outputs.flatMap((output, i) =>
        ["empty", "cut"].map((what) => ({ output, i, what })),
      );
      for (const f of farms) placeCli(f.dist, made);
      await shareOut(farms, cases, async (f, { output: [name], i, what }) => {
        const built = current(f);
        const file = join(f.dist, built.folder, name);
        const whole = readFileSync(file);
        const bytes = what === "empty" ? Buffer.alloc(0) : whole.subarray(0, whole.length / 2);
        writeFileSync(file, bytes);
        if (how.startsWith("that"))
          writeFileSync(
            join(f.dist, "built.json"),
            JSON.stringify({
              ...built,
              outputs: built.outputs.with(i, [name, bytes.length, sha256(bytes)]),
            }),
          );
        else
          expect(builtForm(built.hookOutputs.includes(i) ? "hook" : "all", f.dist).state).toBe(
            "stale",
          );
        const r = await f.blocked();
        expect(verdict(r), `${name}, ${what}`).toBe("deny");
        // By a hook that ran, the source's if need be, and not for want of one.
        expect(r.out, `${name}, ${what}`).not.toContain("could not run");
        writeFileSync(file, whole);
        writeFileSync(join(f.dist, "built.json"), JSON.stringify(built));
      });
    },
    600_000,
  );

  it("of the same size, among the hook's own, is found by its hash", async () => {
    const [f] = farms as [Farm];
    const built = current(f);
    const name = built.outputs[built.hookOutputs[0] as number]?.[0] as string;
    const file = join(f.dist, built.folder, name);
    const whole = readFileSync(file);
    writeFileSync(
      file,
      whole.map((b, i) => (i === whole.length - 1 ? 32 : b)),
    );
    expect(builtForm("hook", f.dist)).toMatchObject({ state: "stale" });
    writeFileSync(file, whole);
    expect(builtForm("all", f.dist, true)).toMatchObject({ state: "current" });
  });
});

describe("a source file that cannot be loaded", () => {
  it("whichever of the hook's it is, the hook refuses, from source and with a build made before", async () => {
    // What the hook loads to begin, and what the deciding process loads to decide.
    const files = [
      ...made.built.hook.map((i) => made.built.inputs[i]?.[0] as string),
      "packages/cli/bin/built.mjs",
      ...[
        "hook-run",
        "run",
        "registry",
        "choices",
        "sending",
        "hook",
        "uuid",
        "setup",
        "connect",
      ].map((n) => `packages/cli/src/${n}.ts`),
    ].filter((p) => /\.(?:ts|mjs)$/.test(p) && !p.includes("/scripts/"));
    expect(files).toContain("packages/core/src/no-bypass.ts");
    expect(files).toContain("packages/cli/src/start.ts");
    expect(files.length).toBeGreaterThan(20);
    for (const f of farms) placeCli(f.dist, made);
    await shareOut(farms, files, async (f, path) => {
      writeFileSync(join(f.root, path), "this is ( no module\n");
      await denied(f, `${path}, built`);
      await denied(f, `${path}, source`, undefined, { ENGRAM_BUILT: "0" });
      await denied(f, `${path}, main.ts`, "src/main.ts", { ENGRAM_BUILT: "0" });
      f.restore(path);
    });
  }, 600_000);
});

describe("a check that cannot be loaded", () => {
  it("is the watched hook's to answer, which records the call, as before there was a short path", async () => {
    const [f] = farms as [Farm];
    const path = "packages/core/src/no-bypass.ts";
    writeFileSync(join(f.root, path), "this is ( no module\n");
    const r = await f.blocked(undefined, { ENGRAM_BUILT: "0" });
    f.restore(path);
    expect(verdict(r)).toBe("deny");
    expect(r.out).toContain("the process that checks it ended without an answer");
  }, 60_000);
});

describe("a program that ends without an answer", () => {
  it.each([
    ["nothing at all", ""],
    ["an exit", "process.exit(0);"],
    ["an exit of 1", "process.exit(1);"],
    ["a wait that never ends", "await new Promise(() => {});"],
    ["an error", 'throw new Error("broken");'],
    [
      "an error nobody waits for",
      'setTimeout(() => { throw new Error("later"); }, 5); await new Promise((d) => setTimeout(d, 50));',
    ],
    [
      "a promise nobody waits for",
      'Promise.reject(new Error("lost")); await new Promise((d) => setTimeout(d, 50));',
    ],
    [
      "a hook begun and not answered",
      'globalThis[Symbol.for("engram.ran")] = "started"; process.exit(0);',
    ],
  ])(
    "%s: refused by the launcher, in the form a harness reads",
    async (_what, text) => {
      const root = mkdtempSync(join(dir, "launcher-"));
      const cli = join(root, "packages", "cli");
      mkdirSync(join(cli, "src"), { recursive: true });
      mkdirSync(join(cli, "bin"));
      writeFileSync(join(root, "package.json"), '{"type":"module"}');
      for (const n of ["engram.mjs", "built.mjs"])
        writeFileSync(join(cli, "bin", n), readFileSync(join(REPO, "packages/cli/bin", n)));
      writeFileSync(join(cli, "src", "start.ts"), text);
      const at = { cwd: root, home: root, input: "{}" };
      for (const args of [
        ["hook", "claude-code"],
        ["hook", "--root", "x", "codex"],
      ]) {
        const r = await runCli(join(cli, "bin", "engram.mjs"), args, at);
        expect(verdict(r), r.out + r.err).toBe("deny");
        expect(r.code).toBe(0);
        expect(r.out).toContain("the hook could not run");
      }
      // Any other command ends as Node ends it.
      const plain = await runCli(join(cli, "bin", "engram.mjs"), ["read"], at);
      expect(plain.out).toBe("");
    },
    60_000,
  );
});
