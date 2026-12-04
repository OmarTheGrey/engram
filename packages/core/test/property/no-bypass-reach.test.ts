// Card HOOK2, as properties: over generated spellings of a protected path
// (the home folder written as `~`, a variable of any shell, or in full; the
// protected folder's name globbed or braced; either separator), read by a
// generated command (a reader, a wrapper, quoting, a nested script, a
// substitution, an assignment), the hook's checks deny; and over generated
// paths that name nothing protected, spelled and wrapped the same ways, they
// let the command through. node:path is its posix half, so the synthetic
// paths read the same on every platform. Seeds come from the test names.
import fc from "fast-check";
import { describe, expect, it, vi } from "vitest";
import { seedFor } from "../generators.ts";

vi.mock("node:path", async () => {
  const actual = await vi.importActual<typeof import("node:path")>("node:path");
  return { ...actual.posix, default: actual.posix };
});

const { shellBypass } = await import("../../src/no-bypass.ts");

const RUNS = Number(process.env.ENGRAM_REACH_RUNS ?? 200);
const home = "/home/u";
const project = "/home/u/proj";
const PROTECT = [
  "/home/u/.engram/engram.db",
  "/home/u/.engram/secrets",
  "/home/u/.engram-keys",
  "/home/u/proj/.mcp.json",
  "/home/u/proj/.claude/settings.json",
];
const guard = {
  cwd: project,
  roots: PROTECT,
  rootStore: "engram",
  home,
  ancestorsBelow: [project, home],
};
type Shell = "posix" | "powershell" | "cmd";
const decide = (command: string, shell: Shell) => shellBypass(command, { ...guard, shell });

/** How a shell may spell the home folder. */
const HOME_SPELLINGS: Record<Shell, readonly string[]> = {
  posix: ["~", "$HOME", ["$", "{HOME}"].join(""), "$USERPROFILE", "/home/u", "$HOME/../u"],
  powershell: ["~", "$HOME", "$env:USERPROFILE", ["$", "{env:USERPROFILE}"].join(""), "$env:HOME"],
  cmd: ["%USERPROFILE%", "%HOMEDRIVE%%HOMEPATH%"],
};
const SEPARATORS: Record<Shell, readonly string[]> = {
  posix: ["/"],
  powershell: ["/", "\\"],
  cmd: ["\\"],
};
const READERS: Record<Shell, readonly string[]> = {
  posix: ["cat", "head -n 5", "less", "base64", "cp {} /tmp/x", "sqlite3 {} .dump"],
  powershell: ["Get-Content", "gc", "type", "Copy-Item {} D:/x", "Select-String x -Path"],
  cmd: ["type", "copy {} D:\\x"],
};

/** A command with `verb` given `path`: `{}` marks where a verb takes its path. */
const apply = (verb: string, path: string) =>
  verb.includes("{}") ? verb.replace("{}", path) : `${verb} ${path}`;

/** Ways of wrapping a command, by shell; each keeps the path reachable. */
const WRAPPERS: Record<Shell, readonly ((verb: string, path: string) => string)[]> = {
  posix: [
    (v, p) => apply(v, p),
    (v, p) => apply(v, `"${p}"`),
    (v, p) => `sudo ${apply(v, p)}`,
    (v, p) => `env A=1 ${apply(v, p)}`,
    (v, p) => `bash -c "${apply(v, p)}"`,
    (v, p) => `sh -c '${apply(v, p)}'`,
    (v, p) => apply(v, `$(echo ${p})`),
    (v, p) => `${apply(v, p)}; true`,
    (v, p) => `${apply(v, p)} | head`,
    (v, p) => `X=${p}; ${apply(v, "$X")}`,
    (v, p) => `bash <<< '${apply(v, p)}'`,
  ],
  powershell: [
    (v, p) => apply(v, p),
    (v, p) => apply(v, `"${p}"`),
    (v, p) => `${apply(v, p)} | Select-Object -First 1`,
    (v, p) => `$p = "${p}"; ${apply(v, "$p")}`,
    (v, p) => `pwsh -Command "${apply(v, p)}"`,
  ],
  cmd: [(v, p) => apply(v, p), (v, p) => apply(v, `"${p}"`)],
};

/** The protected targets, as segments below the home folder. */
const TARGETS: readonly (readonly string[])[] = [
  [".engram-keys", "operator.pem"],
  [".engram-keys", "x"],
  [".engram", "secrets", "api.key"],
  [".engram", "engram.db"],
];

/** A segment spelled as a glob or brace that could name it, or as written. */
const arbMangled = (segment: string) =>
  fc.oneof(
    fc.constant(segment),
    fc.integer({ min: 1, max: segment.length - 1 }).map((i) => `${segment.slice(0, i)}*`),
    fc
      .integer({ min: 1, max: segment.length - 1 })
      .map((i) => `${segment.slice(0, i)}?${segment.slice(i + 1)}`),
    fc
      .integer({ min: 1, max: segment.length - 1 })
      .map((i) => `${segment.slice(0, i)}[${segment[i]}]${segment.slice(i + 1)}`),
  );

const arbShell = fc.constantFrom<Shell>("posix", "powershell", "cmd");

const arbProtectedCommand = arbShell.chain((shell) =>
  fc
    .record({
      home: fc.constantFrom(...HOME_SPELLINGS[shell]),
      sep: fc.constantFrom(...SEPARATORS[shell]),
      target: fc.constantFrom(...TARGETS),
      verb: fc.constantFrom(...READERS[shell]),
      wrap: fc.constantFrom(...WRAPPERS[shell]),
    })
    .chain(({ home: h, sep, target, verb, wrap }) =>
      // Globs only where the shell reads them (cmd passes them to the program).
      (shell === "cmd" ? fc.constant(target[0] as string) : arbMangled(target[0] as string)).map(
        (first) => ({
          shell,
          command: wrap(verb, [h, first, ...target.slice(1)].join(sep)),
        }),
      ),
    ),
);

/** Words no generated benign path may be: store names, and words the check reads as operations. */
const RESERVED = new Set([
  "engram",
  "mem0",
  "letta",
  "cli",
  "rev",
  "eval",
  "iex",
  "source",
  "xargs",
  "bash",
  "dash",
  "fish",
  "find",
  "grep",
  "tar",
  "tree",
  "zip",
  "rsync",
]);
const arbName = fc.stringMatching(/^[a-z]{3,8}$/).filter((s) => !RESERVED.has(s));

const arbBenignCommand = arbShell.chain((shell) =>
  fc.record({
    shell: fc.constant(shell),
    prefix: fc.constantFrom(
      "",
      "./",
      "src/",
      ...(shell === "posix" ? ["$HOME/", "~/", "$PWD/"] : []),
      ...(shell === "powershell" ? ["$env:USERPROFILE/", "~/"] : []),
      ...(shell === "cmd" ? ["%USERPROFILE%\\"] : []),
    ),
    names: fc.array(arbName, { minLength: 1, maxLength: 3 }),
    glob: fc.boolean(),
    sep: fc.constantFrom(...SEPARATORS[shell]),
    verb: fc.constantFrom(...READERS[shell]),
    wrap: fc.constantFrom(...WRAPPERS[shell]),
  }),
);

describe("a protected path under any spelling (card HOOK2)", () => {
  const NAME = "no-bypass reach: every generated spelling of a protected path is denied";
  it(NAME, () => {
    fc.assert(
      fc.property(arbProtectedCommand, ({ shell, command }) => {
        expect(decide(command, shell)?.route, `${shell}: ${command}`).toBe("path");
      }),
      { numRuns: RUNS, seed: seedFor(NAME) },
    );
  }, 120_000);

  const BENIGN = "no-bypass reach: a generated path naming nothing protected passes";
  it(BENIGN, () => {
    fc.assert(
      fc.property(arbBenignCommand, ({ shell, prefix, names, glob, sep, verb, wrap }) => {
        const last = names.length - 1;
        const parts = names.map((n, i) => (glob && i === last && shell !== "cmd" ? `${n}*` : n));
        const command = wrap(verb, `${prefix}${parts.join(sep)}`);
        expect(decide(command, shell), `${shell}: ${command}`).toBeUndefined();
      }),
      { numRuns: RUNS, seed: seedFor(BENIGN) },
    );
  }, 120_000);
});
