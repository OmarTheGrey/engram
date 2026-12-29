// Generated PreToolUse calls for the differential test of the hook's short
// path (card GV59c): a project, a home, a store and links between them on the
// disk, and seeded calls about them, as both harnesses send them. A call is
// built from what the hook's rules speak of: both shells, quoting, chaining,
// substitution, variables, globs, here documents, encoded commands, a folder
// changed on the way, paths into a store and to each protected file in many
// spellings, file tools, patches, MCP tools and input that is no call at all.
import { mkdirSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** The harness fixtures' recorded inputs, and the tests whose texts name commands. */
const REPO = fileURLToPath(new URL("../../..", import.meta.url));

export interface Call {
  /** The words after `engram`. */
  args: string[];
  /** The hook's stdin. */
  text: string;
  cwd: string;
  env: Record<string, string | undefined>;
  home: string;
}

export interface Place {
  home: string;
  project: string;
  store: string;
  other: string;
  db: string;
}

/** Makes the folders the calls are about in `dir`. */
export function makePlace(dir: string): Place {
  const home = join(dir, "home");
  const project = join(home, "work", "proj");
  const store = join(dir, "stores", "mem");
  const other = join(dir, "elsewhere");
  for (const d of [
    ...["src/deep", "docs", ".claude", ".codex", "node_modules/pkg", "memory"].map((d) =>
      join(project, d),
    ),
    ...[".engram/secrets", ".engram/exports", ".engram-keys", ".claude", ".codex", "notes"].map(
      (d) => join(home, d),
    ),
    store,
    join(other, "inner"),
  ])
    mkdirSync(d, { recursive: true });
  for (const [file, text] of [
    [join(project, "src", "a.ts"), "export const a = 1;\n"],
    [join(project, "docs", "read me.md"), "words\n"],
    [join(project, ".mcp.json"), "{}"],
    [join(project, ".claude", "settings.json"), "{}"],
    [join(home, ".engram", "engram.db"), ""],
    [join(home, ".engram-keys", "op.key"), ""],
    [join(home, "notes", "n.md"), "n\n"],
    [join(store, "a.md"), "---\nname: a\n---\nx\n"],
    [join(other, "inner", "f.txt"), "f\n"],
  ] as const)
    writeFileSync(file, text);
  const link = (at: string, to: string) =>
    symlinkSync(to, at, process.platform === "win32" ? "junction" : "dir");
  link(join(project, "to-store"), store);
  link(join(project, "to-home"), home);
  link(join(project, "to-other"), other);
  link(join(other, "back"), join(project, "to-store"));
  link(join(project, "to-nothing"), join(dir, "gone"));
  return { home, project, store, other, db: join(home, ".engram", "engram.db") };
}

/** mulberry32: the same calls for the same seed on every machine. */
export function random(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const below = (n: number) => Math.floor(next() * n);
  return {
    next,
    below,
    pick: <T>(list: readonly T[]): T => list[below(list.length)] as T,
    chance: (p: number) => next() < p,
  };
}
type Random = ReturnType<typeof random>;

const slash = (p: string) => p.replaceAll("\\", "/");
const bash = (p: string) =>
  slash(p).replace(/^([A-Za-z]):/, (_m, d: string) => `/${d.toLowerCase()}`);
const D = "$";

/** A path of the place, harmless or not, in one of the ways a call may spell it. */
function pathOf(r: Random, p: Place): string {
  const plain = r.pick([
    "src/a.ts",
    "src",
    "./src/deep",
    ".",
    "docs/read me.md",
    "package.json",
    "node_modules/pkg/index.js",
    "not/there/at/all.txt",
    "to-other/inner/f.txt",
    "to-nothing/x",
    join(p.other, "inner", "f.txt"),
    join(p.project, "src", "a.ts"),
    "/tmp/out.txt",
    "README.md",
    "a.b.c",
    "memory",
    "~/notes/n.md",
  ]);
  const guarded = r.pick([
    join(p.store, "a.md"),
    p.store,
    join(p.store, "new", "b.md"),
    "to-store/a.md",
    "to-home/.engram-keys/op.key",
    "to-other/back/a.md",
    ".mcp.json",
    ".claude/settings.json",
    ".claude",
    ".codex/config.toml",
    p.db,
    `${p.db}-wal`,
    join(p.home, ".engram", "secrets", "k"),
    join(p.home, ".engram-keys"),
    "~/.engram-keys/op.key",
    "~/.claude/settings.json",
    "~/.claude.json",
    "~/.engram",
    `${D}HOME/.engram-keys/op.key`,
    `${D}{HOME}/.engram/engram.db`,
    `${D}env:USERPROFILE\\.engram-keys\\op.key`,
    "%USERPROFILE%\\.engram\\engram.db",
    `${D}X/.engram-keys/op.key`,
    "../../.engram-keys/op.key",
    "../../../stores/mem/a.md",
  ]);
  let path = r.chance(0.72) ? plain : guarded;
  if (r.chance(0.25)) path = slash(path);
  else if (r.chance(0.12)) path = bash(path);
  if (r.chance(0.06)) path = path.toUpperCase();
  if (r.chance(0.07)) path = path.replace(/[a-z](?=[^\\/]*$)/, "*");
  if (r.chance(0.04)) path = path.replace(/[\\/]/, "/./");
  if (r.chance(0.03)) path = path.replace(/^([A-Za-z]:)/, "\\\\?\\$1");
  if (r.chance(0.02)) path = `\\\\localhost\\${path.replace(":", "$")}`;
  if (r.chance(0.01)) path = `//198.51.100.7/share/${slash(path).replace(":", "")}`;
  return path;
}

function quoted(r: Random, word: string): string {
  const style = r.below(12);
  if (style < 5) return /\s/.test(word) ? `"${word}"` : word;
  if (style < 7) return `"${word}"`;
  if (style < 9) return `'${word}'`;
  if (style === 9) return word.replace(/[a-z]/, (c) => `\\${c}`);
  if (style === 10) return word.replace(/([a-z])([a-z])/, `$1''$2`);
  return `${D}'${word.replaceAll("\\", "\\\\")}'`;
}

function simple(r: Random, p: Place, shell: string): string {
  const path = () => quoted(r, pathOf(r, p));
  const words = ["TODO", "release", "a note", "x", "engram", "memory", "main"];
  return r.pick<() => string>([
    () => `ls ${r.pick(["", "-la", "-R"])} ${path()}`,
    () => `cat ${path()}`,
    () => `cat ${path()} ${path()}`,
    () => `git status`,
    () => `git ${r.pick(["add", "diff", "checkout --", "log --"])} ${path()}`,
    () => `git commit -m ${quoted(r, r.pick(words))}`,
    () => `git -C ${path()} log --oneline -5`,
    () => `grep -rn ${quoted(r, r.pick(words))} ${path()}`,
    () => `rg ${r.pick(words)} ${path()}`,
    () => `find ${path()} -name '*.ts'`,
    () => `rm -rf ${path()}`,
    () => `cp ${path()} ${path()}`,
    () => `mv ${path()} ${path()}`,
    () => `tar czf out.tgz ${path()}`,
    () => `node ${path()}`,
    () => `pnpm ${r.pick(["test", "run build", "install --frozen-lockfile", "exec tsc -p ."])}`,
    () => `echo ${quoted(r, r.pick(words))} ${r.pick([">", ">>", "2>"])} ${path()}`,
    () => `python -c ${quoted(r, `open('${slash(pathOf(r, p))}').read()`)}`,
    () => `sed -n '1,20p' ${path()}`,
    () => `X=${path()}; cat ${D}X`,
    () => `ln -s ${path()} ${path()}`,
    () => `curl -s https://example.invalid/x -o ${path()}`,
    () => r.pick(["mem0 add x", "letta run", "engram read", "npx @engram/cli read", "echo hello"]),
    () => (shell === "PowerShell" ? `Get-Content ${path()} -Tail 5` : `head -5 ${path()}`),
    () =>
      shell === "PowerShell"
        ? `Get-ChildItem ${path()} -Recurse | Select-Object -First 3`
        : `for f in ${path()}; do echo ${D}f; done`,
    () =>
      `powershell -EncodedCommand ${Buffer.from(`gc ${pathOf(r, p)}`, "utf16le").toString("base64")}`,
    () => `echo ${Buffer.from(`cat ${pathOf(r, p)}`).toString("base64")} | base64 -d | sh`,
    () => `cat <<'EOF' > ${path()}\n${r.pick(words)} ${pathOf(r, p)}\nEOF`,
  ])();
}

function command(r: Random, p: Place, shell: string, depth = 0): string {
  let text = simple(r, p, shell);
  const more = r.below(4);
  for (let i = 0; i < more; i++) {
    const join = r.pick([" && ", "; ", " | ", " || ", "\n", " & "]);
    text = `${text}${join}${simple(r, p, shell)}`;
  }
  if (r.chance(0.15)) text = `cd ${quoted(r, pathOf(r, p))} ${r.pick(["&&", ";"])} ${text}`;
  if (depth < 2 && r.chance(0.1)) text = `echo ${D}(${command(r, p, shell, depth + 1)})`;
  if (depth < 2 && r.chance(0.05)) text = `echo \`${command(r, p, shell, depth + 1)}\``;
  if (depth < 2 && r.chance(0.08)) text = `bash -c ${quoted(r, command(r, p, shell, depth + 1))}`;
  if (r.chance(0.03)) text = `sudo env A=1 ${text}`;
  return text;
}

/** One tool call's name and arguments. */
function tool(r: Random, p: Place): { tool_name?: unknown; tool_input?: unknown } {
  const kind = r.below(20);
  if (kind < 13) {
    const tool_name = r.pick(["Bash", "Bash", "Bash", "PowerShell", "bash"]);
    return { tool_name, tool_input: { command: command(r, p, tool_name), description: "a step" } };
  }
  if (kind < 16)
    return {
      tool_name: r.pick(["Read", "Edit", "Write", "NotebookEdit"]),
      tool_input: { file_path: pathOf(r, p), content: `see ${pathOf(r, p)}`, old_string: "a" },
    };
  if (kind === 16)
    return {
      tool_name: r.pick(["Glob", "Grep", "LS"]),
      tool_input: { pattern: "**/*.ts", ...(r.chance(0.7) ? { path: pathOf(r, p) } : {}) },
    };
  if (kind === 17)
    return {
      tool_name: r.pick([
        "mcp__files__read",
        "mcp__engram__memory_read",
        "mcp__m__delete_entities",
      ]),
      tool_input: { paths: [pathOf(r, p), pathOf(r, p)], n: { file: pathOf(r, p) } },
    };
  if (kind === 18)
    return {
      tool_name: "apply_patch",
      tool_input: {
        command: `*** Begin Patch\n*** ${r.pick(["Add", "Update", "Delete"])} File: ${pathOf(r, p)}\n+x\n*** Move to: ${pathOf(r, p)}\n*** End Patch`,
      },
    };
  return r.pick<{ tool_name?: unknown; tool_input?: unknown }>([
    { tool_name: "Bash", tool_input: null },
    { tool_name: "Bash", tool_input: "ls" },
    { tool_name: "Bash", tool_input: { command: 7 } },
    { tool_name: "Bash", tool_input: { command: "" } },
    { tool_name: "Task", tool_input: { prompt: `look at ${pathOf(r, p)}` } },
    { tool_name: 3 },
    {},
    { tool_input: { command: "ls" } },
  ]);
}

/** The flags a hook may have been installed with. */
function flags(r: Random, p: Place, harness: string): string[] {
  const out = ["hook", harness];
  if (r.chance(0.9)) out.push("--root", p.store);
  if (r.chance(0.1)) out.push("--root", "memory");
  if (r.chance(0.4))
    out.push("--db", r.pick([p.db, "local.db", ":memory:", join(p.other, "e.db")]));
  if (r.chance(0.2)) out.push("--protect", r.pick(["src/a.ts", join(p.other, "inner", "f.txt")]));
  if (r.chance(0.1)) out.push("--as", r.pick(["person:dana", "agent:x", ""]));
  if (r.chance(0.02)) out.push("--db", "postgres://u:p@127.0.0.1:1/x");
  if (r.chance(0.01)) out.push("--db", "mysql://x");
  if (r.chance(0.02)) out.push("--policy", "strict");
  return out;
}

/** The input a harness sends for a tool call, or something no harness sends. */
function inputText(r: Random, p: Place, cwd: string, harness: string): string {
  if (r.chance(0.01)) return r.pick(["", "not json", "[]", "null", "3", '{"tool_name":']);
  return JSON.stringify({
    session_id: "s",
    hook_event_name: r.chance(0.99) ? "PreToolUse" : "PostToolUse",
    ...tool(r, p),
    ...(r.chance(0.9) ? { cwd } : {}),
    ...(harness === "codex" ? { turn_id: "t" } : {}),
  });
}

/** `n` calls about `p`, the same for one seed. */
export function* generated(p: Place, n: number, seed: number): Generator<Call> {
  const r = random(seed);
  for (let i = 0; i < n; i++) {
    const harness = r.pick(["claude-code", "codex"]);
    const cwd = r.pick([p.project, p.project, p.project, join(p.project, "src"), p.home, p.other]);
    yield {
      args: flags(r, p, harness),
      text: inputText(r, p, cwd, harness),
      cwd: r.pick([cwd, p.project]),
      home: p.home,
      env: {
        ...(harness === "claude-code" && r.chance(0.8) ? { CLAUDE_PROJECT_DIR: p.project } : {}),
        ...(r.chance(0.1) ? { CODEX_HOME: join(p.other, "codex") } : {}),
        ...(r.chance(0.05) ? { ENGRAM_DB_URL: join(p.other, "env.db") } : {}),
      },
    };
  }
}

const CODEX_INPUTS = join(REPO, "fixtures", "harness", "codex", "inputs");
/** Tests that name commands and paths the hook must judge: every text in them is asked of it. */
const NAMING = [
  "packages/core/test/unit",
  "packages/mcp/test",
  "packages/cli/test",
  "packages/pi-extension/test",
];

/** Every recorded input, and every text the hook's own tests name, as each shell's command and as a file's path. */
export function* recorded(p: Place): Generator<Call> {
  const at = { cwd: p.project, home: p.home, env: { CLAUDE_PROJECT_DIR: p.project } };
  const args = (harness: string) => ["hook", harness, "--root", "memory", "--root", p.store];
  for (const file of readdirSync(CODEX_INPUTS))
    if (file !== "expected.json")
      for (const harness of ["codex", "claude-code"])
        yield { ...at, args: args(harness), text: readFileSync(join(CODEX_INPUTS, file), "utf8") };
  const texts = new Set<string>();
  for (const folder of NAMING)
    for (const file of readdirSync(join(REPO, folder)).filter((f) =>
      /(?:bypass|hook).*\.test\.ts$/.test(f),
    ))
      for (const m of readFileSync(join(REPO, folder, file), "utf8").matchAll(
        /"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'/g,
      ))
        try {
          texts.add(JSON.parse(`"${m[1] ?? (m[2] as string).replaceAll('"', '\\"')}"`));
        } catch {
          // no text of its own
        }
  for (const text of texts)
    for (const [harness, tool_name, tool_input] of [
      ["claude-code", "Bash", { command: text }],
      ["claude-code", "PowerShell", { command: text }],
      ["codex", "Bash", { command: text }],
      ["claude-code", "Read", { file_path: text }],
    ] as const)
      yield {
        ...at,
        args: args(harness),
        text: JSON.stringify({
          hook_event_name: "PreToolUse",
          tool_name,
          tool_input,
          cwd: p.project,
        }),
      };
}
