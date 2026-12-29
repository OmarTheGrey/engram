// Every file of packages/cli that is a program (card GV59c's review): one
// that Node can be given to run the CLI, or a part of it, is refused to a
// shell command as `engram` itself is, however the command comes to it. A new
// one with no route in core's no-bypass fails here.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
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
    // Another project's cli is its own affair.
    for (const command of ["node cli/dist/index.js", "node cli/src/index.ts", "ls cli/dist"])
      expect(blockedStoreCommand(command, STORE_COMMANDS), command).toBeUndefined();
  }, 60_000);
});
