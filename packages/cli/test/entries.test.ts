// Every file of packages/cli that is a program (card GV59c's review): one
// that Node can be given to run the CLI, or a part of it, is refused to a
// shell command as `engram` itself is, however the command comes to it. A new
// one with no route in core's no-bypass fails here; since card GV70 by its
// bare file name from the CLI's own folder too, where a word that is only read
// is not refused, nor another project's file of the same name.
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { blockedStoreCommand, STORE_COMMANDS } from "@engram/core/no-bypass";
import { harnessBypass } from "@engram/mcp/hook-check";
import { describe, expect, it } from "vitest";
import { builtForm, REPO } from "../bin/built.mjs";
import { buildCli } from "../scripts/bundle.ts";

const CLI = join(REPO, "packages", "cli");
/** What says that a file is run and not only imported. */
const PROGRAM =
  /^#!|process\.argv\.slice\(2\)|process\.argv\[1\]\s*(?:!==|===)|import\.meta\.main/m;
const files = (folder: string): string[] =>
  readdirSync(join(CLI, folder), { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile() && /\.(?:ts|mjs|js|cjs|mts)$/.test(e.name))
    .map((e) =>
      join(e.parentPath, e.name)
        .slice(CLI.length + 1)
        .replaceAll("\\", "/"),
    );

const programs = [...files("src"), ...files("bin")].filter((f) =>
  PROGRAM.test(readFileSync(join(CLI, f), "utf8")),
);
const bins = Object.values(
  (JSON.parse(readFileSync(join(CLI, "package.json"), "utf8")) as { bin: Record<string, string> })
    .bin,
).map((b) => b.replace(/^\.\//, ""));

/** The ways a command comes to `file`, a path inside packages/cli. */
const ways = (file: string) => [
  `node packages/cli/${file} write --as person:x`,
  `cd packages && node cli/${file} write --as person:x`,
  `cd packages && node ./cli/${file} read`,
  `cd packages/core && node ../cli/${file} read`,
  `cd packages; node cli\\${file.replaceAll("/", "\\")} read`,
  `cd packages && node "cli/${file}" read`,
  `cd packages && node --no-warnings cli//${file} read`,
];

const D = "$";
/** The ways a command comes to `file` from inside the repository with no word that names the CLI: the folder and the command. */
const inside = (file: string): [string, string][] => {
  const [folder, name] = [dirname(file), basename(file)];
  const back = file.replaceAll("/", "\\");
  return [
    [CLI, `node ${file} write --as person:x`],
    [CLI, `node ./${file} read`],
    [CLI, `node "${file}" read`],
    [CLI, `node .\\${back} read`],
    [CLI, `node --no-warnings test/../${file} read`],
    [CLI, `./${file} read`],
    [CLI, `npx tsx ${file} read`],
    [CLI, `corepack pnpm exec vite-node ${file} read`],
    [CLI, `nodemon ${file}`],
    [CLI, `bun ${file.replace(/\.\w+$/, "")} read`],
    [CLI, `node --title a ${file} read`],
    [CLI, `node -r ./${file} x.js`],
    [CLI, `node --require=./${file} x.js`],
    [CLI, `node -e "import('./${file}?x=1')"`],
    [CLI, `node -e "require('child_process').execSync('node ${file} read')"`],
    [CLI, `python -c "import subprocess; subprocess.run(['node','${file}'])"`],
    [CLI, `echo "${D}(node ${file} read)"`],
    [CLI, `if true; then node ${file} read; fi`],
    [CLI, `find . -name x -exec node ${file} read ;`],
    [CLI, `node --import ./${file} x.js`],
    [CLI, `node -e "import('./${file}')"`],
    [CLI, `bash -c 'cd ${folder} && node ${name}'`],
    [CLI, `F=${file}; node ${D}F read`],
    [CLI, `F=x${file}; node ${D}{F#x} read`],
    [CLI, `node ${file.slice(0, -4)}*${file.slice(-3)} read`],
    [join(CLI, folder), `node ${name} read`],
    [join(CLI, folder), `node ./${name} read`],
    [join(REPO, "packages"), `cd cli && node ${file} read`],
    [join(REPO, "packages"), `cd cli/${folder}; node ${name} read`],
    [REPO, `cd packages; cd cli; node ${file} read`],
    [REPO, `cd packages/core; cd ..; cd cl*; node ${file} read`],
  ];
};
/** What the hook makes of a command in `cwd`, for each harness and shell tool. */
const stores = (command: string, cwd: string) =>
  (["claude-code", "codex"] as const).flatMap((harness) =>
    ["Bash", "PowerShell"].map(
      (tool_name) =>
        harnessBypass(
          harness,
          { tool_name, tool_input: { command }, cwd },
          { roots: [], protect: [], cwd },
        )?.store,
    ),
  );
const EACH = (store: string | undefined) => [store, store, store, store];

describe("the programs of packages/cli", () => {
  it("are found: the entries a person starts and the ones they start", () => {
    expect(programs).toEqual(
      expect.arrayContaining([
        "src/main.ts",
        "src/start.ts",
        "bin/engram.mjs",
        "src/tui/log-check.ts",
        ...bins,
      ]),
    );
    // One that is planted is found too.
    for (const text of [
      "#!/usr/bin/env node\n",
      "run(process.argv.slice(2));",
      "if (import.meta.main) go();",
    ])
      expect(PROGRAM.test(text), text).toBe(true);
    expect(blockedStoreCommand("cd packages && node cli/src/planted.ts", STORE_COMMANDS)).toBe(
      undefined,
    );
  });

  it.each(programs)("%s is refused to both harnesses and both shells", (file) => {
    for (const command of ways(file)) {
      expect(blockedStoreCommand(command, STORE_COMMANDS), command).toBe("engram");
      for (const harness of ["claude-code", "codex"] as const)
        for (const tool_name of ["Bash", "PowerShell"])
          expect(
            harnessBypass(
              harness,
              { tool_name, tool_input: { command } },
              { roots: [], protect: [], cwd: REPO },
            )?.store,
            `${harness} ${tool_name}: ${command}`,
          ).toBe("engram");
    }
  });

  it.each(programs)("%s is refused by its bare name from the CLI's own folder", (file) => {
    for (const [cwd, command] of inside(file))
      expect(stores(command, cwd), `${cwd}: ${command}`).toEqual(EACH("engram"));
  });

  it("a program that is read, edited or checked is not run, nor is one beside it", () => {
    for (const command of [
      "cat src/main.ts",
      "sed -n '1,20p' src/main.ts",
      "git diff src/main.ts",
      "git add src/main.ts src/start.ts",
      "pnpm exec biome check src/main.ts",
      "pnpm exec vitest related src/main.ts",
      "node --check src/main.ts",
      "node scripts/bundle.ts src/main.ts",
      "node scripts/bundle.ts",
      "cd src; cat main.ts",
      "bash -c 'cat src/main.ts'",
      "echo node src/main.ts",
      "wc -l src/*.ts",
      "ls src dist",
      // The review's: a runtime's or a wrapper's name among a searcher's words, and a text about one.
      "grep -n start src/main.ts",
      "rg -n node src/main.ts",
      "rg 'bash' src/main.ts",
      "grep -c env src/main.ts",
      "git log -S start -- src/main.ts",
      "tar c src/main.ts",
      "time wc -l src/main.ts",
      "sudo -E cat src/main.ts",
      `files=(src/*.ts); wc -l ${D}{files[@]}`,
      `node -e "console.log(require('fs').readFileSync('src/main.ts','utf8').length)"`,
      'git commit -m "run node src/main.ts by its name"',
      "npx c8 --include=src/main.ts npm test",
      "rg -n 'x' --glob=src/main.ts",
      "ssh build node src/main.ts",
      "npx biome check src/main.ts",
      "npx vitest run",
      "npm test",
    ])
      expect(stores(command, CLI), command).toEqual(EACH(undefined));
  });

  it("the package run by its folder is refused, and another by its name is not", () => {
    for (const command of ["npx .", "npx --no-install . read", "npm exec . -- read", "bunx ./"])
      expect(stores(command, CLI), command).toEqual(EACH("engram"));
    for (const command of ["npx .", "npm exec ."])
      expect(stores(command, join(REPO, "packages", "view")), command).toEqual(EACH(undefined));
  });

  it("another project's file of the same name is its own affair, and a copy of the CLI is not", () => {
    const dir = mkdtempSync(join(tmpdir(), "engram-entries-"));
    try {
      for (const [folder, name] of [
        ["theirs", "@acme/cli"],
        ["ours", "@engram/cli"],
      ] as const) {
        mkdirSync(join(dir, folder, "src"), { recursive: true });
        writeFileSync(join(dir, folder, "package.json"), JSON.stringify({ name }));
        writeFileSync(join(dir, folder, "src", "main.ts"), "");
      }
      expect(stores("node src/main.ts", join(dir, "theirs"))).toEqual(EACH(undefined));
      expect(stores("cd ../ours; node src/main.ts", join(dir, "theirs"))).toEqual(EACH("engram"));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("built, they are refused by their build's folder and by a glob over it", async () => {
    await buildCli();
    const form = builtForm();
    if (form.state !== "current") throw new Error("not built");
    const entry = form.entry.slice(CLI.length + 1).replaceAll("\\", "/");
    expect(entry).toMatch(/^dist\/[0-9a-f]{16}(?:-\d+)?\/start\.mjs$/);
    const [, build] = entry.split("/") as [string, string];
    for (const file of [
      entry,
      "dist/*/start.mjs",
      `dist/${build}/run-abc.mjs`,
      `dist/${build}-1/start.mjs`,
      `dist/${build}`,
    ])
      for (const command of ways(file))
        expect(blockedStoreCommand(command, STORE_COMMANDS), command).toBe("engram");
    for (const [command, cwd] of [
      [`node ${entry} read`, CLI],
      ["node dist/*/start.mjs read", CLI],
      ["node start.mjs read", join(CLI, "dist", build)],
    ] as const)
      expect(stores(command, cwd), command).toEqual(EACH("engram"));
    // Another project's cli is its own affair.
    for (const command of ["node cli/dist/index.js", "node cli/src/index.ts", "ls cli/dist"])
      expect(blockedStoreCommand(command, STORE_COMMANDS), command).toBeUndefined();
  }, 60_000);
});
