// Card GV6's surfaces in the CLI: `engram guard --guard-batch` and
// `--durability` in process (the guard is answered as without them, its read
// event committed, and the log commits under the mode named); each value is
// checked, a malformed one refused as usage, and both are refused with
// --server (the server opens its own log, engram serve --guard-batch
// --durability); engram mcp refuses --guard-batch beside condition C7's tools
// and both over --server; engram mcp install carries them into the entry.
// Temporary homes only.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkDurabilityMode } from "../src/doctor.ts";
import { cli, logEvents, readArgs, tempDir } from "./helpers.ts";

/** A log holding the Claude Code memory fixture, adopted by dana's read. */
async function adopted() {
  const dir = await tempDir();
  const db = join(dir, "engram.db");
  const r = await cli(readArgs(db, undefined, "release"));
  expect(r.code, r.err).toBe(0);
  return { dir, db };
}

describe("engram guard --guard-batch and --durability (card GV6)", () => {
  it("answers as without them, its read event committed, on a log opened under the mode named", async () => {
    const { db } = await adopted();
    const plain = await cli(["guard", "release freeze", "--owner", "dana", "--db", db, "--json"]);
    expect(plain.code, plain.err).toBe(0);
    const before = logEvents(db).length;
    const g = await cli([
      "guard",
      "release freeze",
      "--guard-batch",
      "0,4",
      "--durability",
      "normal",
      "--owner",
      "dana",
      "--db",
      db,
      "--json",
    ]);
    expect(g.code, g.err).toBe(0);
    const got = JSON.parse(g.out) as { items: { id: string }[]; decision_id: string };
    expect(got.items.map((i) => i.id)).toEqual(
      (JSON.parse(plain.out) as { items: { id: string }[] }).items.map((i) => i.id),
    );
    const appended = logEvents(db).slice(before);
    expect(appended.map((e) => e.op)).toEqual(["read"]);
    expect(appended[0]?.id).toBe(got.decision_id);
    // The mode is the connection's own: the file itself is as it was.
    const target = { backend: "sqlite" as const, path: db, label: db, source: "flag" as const };
    expect(checkDurabilityMode(target, undefined)[0]).toBe("ok");
  });

  it("checks each value, and refuses both with --server", async () => {
    const { db } = await adopted();
    for (const value of ["off", "1.5", "5,0", "1,2,3", "2000"]) {
      const bad = await cli([
        "guard",
        "release",
        "--guard-batch",
        value,
        "--owner",
        "dana",
        "--db",
        db,
      ]);
      expect(bad.code, value).toBe(2);
      expect(bad.err).toMatch(
        /--guard-batch .*: give on, <max_wait_ms> or <max_wait_ms>,<max_size>/,
      );
    }
    const mode = await cli([
      "guard",
      "release",
      "--durability",
      "extra",
      "--owner",
      "dana",
      "--db",
      db,
    ]);
    expect(mode.code).toBe(2);
    expect(mode.err).toMatch(/the modes are full/);
    for (const flag of [
      ["--guard-batch", "on"],
      ["--durability", "normal"],
    ]) {
      const served = await cli([
        "guard",
        "release",
        ...flag,
        "--owner",
        "dana",
        "--server",
        "http://127.0.0.1:9",
      ]);
      expect(served.code, flag[0]).toBe(2);
      expect(served.err).toMatch(/over --server give it to engram serve/);
    }
  });
});

describe("engram mcp and engram mcp install with --guard-batch and --durability (card GV6)", () => {
  it("engram mcp refuses --guard-batch beside condition C7's tools, and both over --server", async () => {
    const c7 = await cli(["mcp", "--as", "person:dana", "--tools", "c7", "--guard-batch", "on"]);
    expect(c7.code).toBe(2);
    expect(c7.err).toMatch(/condition C7's tools/);
    for (const flag of [
      ["--guard-batch", "on"],
      ["--durability", "normal"],
    ]) {
      const served = await cli([
        "mcp",
        "--as",
        "person:dana",
        ...flag,
        "--server",
        "http://127.0.0.1:9",
      ]);
      expect(served.code, flag[0]).toBe(2);
      expect(served.err).toMatch(/over --server give it to engram serve/);
    }
  });

  it("engram mcp install carries both into the entry", async () => {
    const dir = await tempDir();
    const home = await tempDir();
    const r = await cli(
      [
        "mcp",
        "install",
        "claude-code",
        "--no-skill",
        "--guard-batch",
        "2,16",
        "--durability",
        "normal",
        "--as",
        "person:dana",
      ],
      { cwd: dir, home, env: { USERNAME: "Dana" } },
    );
    expect(r.code, r.err).toBe(0);
    const args = (
      JSON.parse(readFileSync(join(dir, ".mcp.json"), "utf8")) as {
        mcpServers: { engram: { args: string[] } };
      }
    ).mcpServers.engram.args;
    expect(args[args.indexOf("--guard-batch") + 1]).toBe("2,16");
    expect(args[args.indexOf("--durability") + 1]).toBe("normal");
  });
});
