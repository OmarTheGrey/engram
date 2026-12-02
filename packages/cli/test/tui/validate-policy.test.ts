// Card README, finding README-1: the TUI's form check (validate.ts) took a
// command's parse and prepare from its first word, so `policy test` and
// `policy diff` were checked as a bare `engram policy`, which takes no
// positionals and no --candidate: every run of either from a form or line
// mode was refused before the call, though the plain command passes. The
// check now uses the subcommand's own parse and prepare, and refuses what the
// plain command refuses with its message.
import { copyFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { command } from "../../src/registry.ts";
import type { Io } from "../../src/run.ts";
import { checkArgv } from "../../src/tui/validate.ts";
import { cli, NOW, REPO, tempDir, testId } from "../helpers.ts";

const SUITE = join(REPO, "packages", "core", "policies", "tests", "medium.yaml");

function ioIn(cwd: string): Io {
  return {
    out: () => undefined,
    err: () => undefined,
    cwd,
    home: join(cwd, "home"),
    now: () => NOW,
    newId: () => testId(1),
    env: {},
    nodeVersion: process.versions.node,
    repo: REPO,
  };
}

const spec = (name: string) => {
  const s = command(name);
  if (s === undefined) throw new Error(`no command ${name}`);
  return s;
};

describe("the form check of policy test and policy diff (finding README-1)", () => {
  it("passes a policy test the plain command runs, and refuses one with no suite as the CLI does", async () => {
    const cwd = await tempDir();
    copyFileSync(SUITE, join(cwd, "suite.yaml"));
    const argv = ["policy", "test", "suite.yaml", "--policy", "medium"];
    expect(checkArgv(spec("policy test"), argv, ioIn(cwd))).toBeUndefined();
    const plain = await cli(argv, { cwd });
    expect(plain.code).toBe(0);
    const missing = ["policy", "test", "--policy", "strict"];
    const said = checkArgv(spec("policy test"), missing, ioIn(cwd));
    expect(said).toBeDefined();
    const refused = await cli(missing, { cwd });
    expect(refused.code).toBe(2);
    expect(refused.err).toContain(said as string);
  });

  it("passes a policy diff the plain command runs, and refuses one with no candidate as the CLI does", async () => {
    const cwd = await tempDir();
    const argv = ["policy", "diff", "--candidate", "medium", "--policy", "medium"];
    expect(checkArgv(spec("policy diff"), argv, ioIn(cwd))).toBeUndefined();
    const plain = await cli(argv, { cwd });
    expect(plain.code).toBe(0);
    const missing = ["policy", "diff", "--policy", "medium"];
    const said = checkArgv(spec("policy diff"), missing, ioIn(cwd));
    expect(said).toBe("policy diff needs --candidate <preset|path>");
    const refused = await cli(missing, { cwd });
    expect(refused.code).toBe(2);
    expect(refused.err).toContain(said as string);
  });

  it("still checks a bare policy as before", async () => {
    const cwd = await tempDir();
    expect(checkArgv(spec("policy"), ["policy", "--policy", "strict"], ioIn(cwd))).toBeUndefined();
    expect(checkArgv(spec("policy"), ["policy", "extra"], ioIn(cwd))).toContain("extra");
  });
});
