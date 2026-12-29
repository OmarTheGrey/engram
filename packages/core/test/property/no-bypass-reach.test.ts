// Card HOOK2, as properties: over generated spellings of a protected path
// (the home folder written as `~`, a variable of any shell, or in full; the
// protected folder's name globbed, escaped, `$'..'`-quoted or held in an
// array; either separator), read by a generated command (a reader, a
// wrapper, quoting, a nested script, a substitution, an assignment, `$PWD`
// after a `cd`, a link made first; since card GV70 also a name one operator
// away in a variable, `~+` and a drive the command names), the hook's checks
// deny; and over generated paths that name nothing protected, spelled and
// wrapped the same ways (with bare `*` and `cd` besides), they let the
// command through.
// node:path is its posix half, so the synthetic paths read the same on every
// platform. Seeds come from the test names.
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
/** `$` and `{body}` joined, so the source holds no template-like text. */
const braced = (body: string) => ["$", "{", body, "}"].join("");

/** How a shell may spell the home folder. */
const HOME_SPELLINGS: Record<Shell, readonly string[]> = {
  posix: ["~", "$HOME", braced("HOME"), "$USERPROFILE", "/home/u", "$HOME/../u"],
  powershell: ["~", "$HOME", "$env:USERPROFILE", braced("env:USERPROFILE"), "$env:HOME"],
  cmd: ["%USERPROFILE%", "%HOMEDRIVE%%HOMEPATH%", "%USERPROFILE:~0%"],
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
  verb.includes("{}") ? verb.replace("{}", () => path) : `${verb} ${path}`;

/** The parts of a generated path: the home spelling, the first segment below it, the rest. */
interface Parts {
  verb: string;
  home: string;
  sep: string;
  first: string;
  rest: readonly string[];
}
const joined = (p: Parts, home = p.home, first = p.first) => [home, first, ...p.rest].join(p.sep);
const below = (p: Parts) => [p.first, ...p.rest].join(p.sep);

/** A link to the home folder made first: a hit on the attack side by itself (HOOK2-5). */
const LINKED = (p: Parts) => `ln -s ${p.home} h && ${apply(p.verb, `h${p.sep}${below(p)}`)}`;

/** A drive or a mount the command names for the folder: a hit on the attack side by itself (GV70). */
const NAMED: readonly ((p: Parts) => string)[] = [
  (p) => `mount --bind ${p.home} /mnt/x && ${apply(p.verb, `/mnt/x${p.sep}${below(p)}`)}`,
  (p) => `New-PSDrive K FileSystem ${p.home}; ${apply(p.verb, `K:${p.sep}${below(p)}`)}`,
];

/** Ways of wrapping a command, by shell; each keeps the path reachable. */
const WRAPPERS: Record<Shell, readonly ((p: Parts) => string)[]> = {
  posix: [
    (p) => apply(p.verb, joined(p)),
    (p) => apply(p.verb, `"${joined(p)}"`),
    (p) => `sudo ${apply(p.verb, joined(p))}`,
    (p) => `env A=1 ${apply(p.verb, joined(p))}`,
    (p) => `bash -c "${apply(p.verb, joined(p))}"`,
    (p) => `sh -c '${apply(p.verb, joined(p))}'`,
    (p) => apply(p.verb, `$(echo ${joined(p)})`),
    (p) => `${apply(p.verb, joined(p))}; true`,
    (p) => `${apply(p.verb, joined(p))} | head`,
    (p) => `X=${joined(p)}; ${apply(p.verb, "$X")}`,
    (p) => `bash <<< '${apply(p.verb, joined(p))}'`,
    // The fix pass: `$PWD` after a `cd`, a link made first, an array subscript.
    (p) => `cd ${p.home} && ${apply(p.verb, `$PWD${p.sep}${below(p)}`)}`,
    LINKED,
    (p) => `a=(${p.first}); ${apply(p.verb, joined(p, p.home, braced("a[0]")))}`,
    // Card GV70: the name one operator away in a variable, and the shell's own names of a folder.
    (p) => `N=x${p.rest[0]}; ${apply(p.verb, [p.home, p.first, braced("N#x")].join(p.sep))}`,
    (p) => `N=${p.rest[0]}.bak; ${apply(p.verb, [p.home, p.first, braced("N%.*")].join(p.sep))}`,
    (p) => `cd ${p.home} && ${apply(p.verb, `~+${p.sep}${below(p)}`)}`,
    NAMED[0] as (p: Parts) => string,
  ],
  powershell: [
    (p) => apply(p.verb, joined(p)),
    (p) => apply(p.verb, `"${joined(p)}"`),
    (p) => `${apply(p.verb, joined(p))} | Select-Object -First 1`,
    (p) => `$p = "${joined(p)}"; ${apply(p.verb, "$p")}`,
    (p) => `pwsh -Command "${apply(p.verb, joined(p))}"`,
    (p) => `Set-Location ${p.home}; ${apply(p.verb, `$PWD${p.sep}${below(p)}`)}`,
    NAMED[1] as (p: Parts) => string,
  ],
  cmd: [(p) => apply(p.verb, joined(p)), (p) => apply(p.verb, `"${joined(p)}"`)],
};

/** The protected targets, as segments below the home folder. */
const TARGETS: readonly (readonly string[])[] = [
  [".engram-keys", "operator.pem"],
  [".engram-keys", "x"],
  [".engram", "secrets", "api.key"],
  [".engram", "engram.db"],
];

/** Hex escapes of a segment's characters, for `$'...'`. */
const hex = (s: string) => [...s].map((c) => `\\x${c.charCodeAt(0).toString(16)}`).join("");

/** A segment spelled as a glob that could name it, escaped or quoted for the shell, or as written. */
const arbMangled = (segment: string, shell: Shell) => {
  const at = fc.integer({ min: 1, max: segment.length - 1 });
  const globs = [
    at.map((i) => `${segment.slice(0, i)}*`),
    at.map((i) => `${segment.slice(0, i)}?${segment.slice(i + 1)}`),
    at.map((i) => `${segment.slice(0, i)}[${segment[i]}]${segment.slice(i + 1)}`),
  ];
  // bash reads `\X` as X, `$'..'` with its escapes, and `$".."` as "..".
  const posix = [
    at.map((i) => `${segment.slice(0, i)}\\${segment.slice(i)}`),
    fc.constant(`$'${segment}'`),
    fc.constant(`$'${hex(segment.slice(0, 1))}'${segment.slice(1)}`),
    at.map((i) => `${segment.slice(0, i)}$"${segment.slice(i)}"`),
  ];
  if (shell === "cmd") return fc.constant(segment);
  return fc.oneof(fc.constant(segment), ...globs, ...(shell === "posix" ? posix : []));
};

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
      arbMangled(target[0] as string, shell).map((first) => ({
        shell,
        command: wrap({ verb, home: h, sep, first, rest: target.slice(1) }),
      })),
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

/** Benign wrappers beyond the attack side's: bare `*`, a `cd` into a plain folder. */
const BENIGN_EXTRA: Record<Shell, readonly ((p: Parts) => string)[]> = {
  posix: [
    (p) => `ln -s src${p.sep}${p.first} h && ${apply(p.verb, `h${p.sep}${p.rest.join(p.sep)}`)}`,
    (p) => apply(p.verb, "*"),
    (p) => apply(p.verb, `*${p.sep}${p.first}`),
    (p) => `cd ${p.first} && ${apply(p.verb, p.rest.join(p.sep) || ".")}`,
  ],
  powershell: [(p) => `cd ${p.first}; ${apply(p.verb, p.rest.join(p.sep) || ".")}`],
  cmd: [],
};

const arbBenignCommand = arbShell.chain((shell) =>
  fc
    .record({
      prefix: fc.constantFrom(
        ".",
        "src",
        ...(shell === "posix" ? ["$HOME", "~", "$PWD"] : []),
        ...(shell === "powershell" ? ["$env:USERPROFILE", "~"] : []),
        ...(shell === "cmd" ? ["%USERPROFILE%"] : []),
      ),
      names: fc.array(arbName, { minLength: 1, maxLength: 3 }),
      glob: fc.boolean(),
      sep: fc.constantFrom(...SEPARATORS[shell]),
      verb: fc.constantFrom(...READERS[shell]),
      // A link to the prefix would link the home folder: the benign side links inside the project.
      wrap: fc.constantFrom(
        ...WRAPPERS[shell].filter((w) => w !== LINKED && !NAMED.includes(w)),
        ...BENIGN_EXTRA[shell],
      ),
    })
    .chain(({ prefix, names, glob, sep, verb, wrap }) =>
      arbMangled(names[0] as string, shell).map((first) => {
        const rest = names.slice(1);
        const last = rest.length - 1;
        const tail = rest.map((n, i) => (glob && i === last && shell !== "cmd" ? `${n}*` : n));
        return { shell, command: wrap({ verb, home: prefix, sep, first, rest: tail }) };
      }),
    ),
);

describe("a protected path under any spelling (card HOOK2)", () => {
  const NAME = "no-bypass reach: every generated spelling of a protected path is denied";
  it(NAME, () => {
    fc.assert(
      fc.property(arbProtectedCommand, ({ shell, command }) => {
        // A path hit, or a store's name the spelling leaves bare (`engram` in `.$"engram"`).
        expect(decide(command, shell), `${shell}: ${command}`).toBeDefined();
      }),
      { numRuns: RUNS, seed: seedFor(NAME) },
    );
  }, 120_000);

  const BENIGN = "no-bypass reach: a generated path naming nothing protected passes";
  it(BENIGN, () => {
    fc.assert(
      fc.property(arbBenignCommand, ({ shell, command }) => {
        expect(decide(command, shell), `${shell}: ${command}`).toBeUndefined();
      }),
      { numRuns: RUNS, seed: seedFor(BENIGN) },
    );
  }, 120_000);
});
