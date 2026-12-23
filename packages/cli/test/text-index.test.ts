// Card GV5's surfaces in the CLI: `engram guard --retrieval index` finds its
// candidates by the plane's text index in process, each explained word by
// word; the flag takes index alone and is refused with --server (the
// server's plane is built with its own, engram serve --retrieval index);
// engram mcp refuses it beside condition C7's tools and over --server; engram
// mcp install carries it into the entry, and refuses it over --server;
// engram doctor reports whether the index exists and agrees with the
// projection, reading the log without changing it. Temporary homes only.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { openWorkspace } from "@engram/server";
import { describe, expect, it } from "vitest";
import { checkTextIndex } from "../src/doctor.ts";
import { cli, logEvents, readArgs, tempDir, testId } from "./helpers.ts";

type Explained = { item_id: string; score: { total: number; components: Record<string, number> } };

/** A log holding the Claude Code memory fixture, adopted by dana's read. */
async function adopted() {
  const dir = await tempDir();
  const db = join(dir, "engram.db");
  const r = await cli(readArgs(db, undefined, "release"));
  expect(r.code, r.err).toBe(0);
  return { dir, db };
}

const target = (db: string) => ({
  backend: "sqlite" as const,
  path: db,
  label: db,
  source: "flag" as const,
});

describe("engram guard --retrieval index (card GV5)", () => {
  it("finds the candidates by the text index, each item's matched words its term components", async () => {
    const { db } = await adopted();
    const before = logEvents(db).length;
    const g = await cli([
      "guard",
      "When is the release freeze?",
      "--retrieval",
      "index",
      "--owner",
      "dana",
      "--db",
      db,
      "--json",
    ]);
    expect(g.code, g.err).toBe(0);
    const answer = JSON.parse(g.out) as { items: { id: string }[]; explanations: Explained[] };
    expect(answer.items.length).toBeGreaterThan(0);
    for (const e of answer.explanations) {
      const words = Object.keys(e.score.components).filter((k) => k.startsWith("term:"));
      expect(words.length, e.item_id).toBeGreaterThan(0);
      for (const w of words) expect(["term:release", "term:freeze"]).toContain(w);
    }
    // One read event, the guard's, as without the option.
    expect(
      logEvents(db)
        .slice(before)
        .map((e) => e.op),
    ).toEqual(["read"]);
    // Without the option no explanation names a matched word.
    const plain = await cli(["guard", "release freeze", "--owner", "dana", "--db", db, "--json"]);
    expect(plain.code, plain.err).toBe(0);
    for (const e of (JSON.parse(plain.out) as { explanations: Explained[] }).explanations)
      expect(Object.keys(e.score.components).some((k) => k.startsWith("term:"))).toBe(false);
  });

  it("takes index alone, and is refused with --server", async () => {
    const { db } = await adopted();
    const bad = await cli([
      "guard",
      "release",
      "--retrieval",
      "core",
      "--owner",
      "dana",
      "--db",
      db,
    ]);
    expect(bad.code).toBe(2);
    expect(bad.err).toMatch(/--retrieval core: the one retrieval is index/);
    const served = await cli([
      "guard",
      "release",
      "--retrieval",
      "index",
      "--owner",
      "dana",
      "--server",
      "http://127.0.0.1:9",
    ]);
    expect(served.code).toBe(2);
    expect(served.err).toMatch(/over --server give it to engram serve/);
  });
});

describe("engram mcp and engram mcp install with --retrieval (card GV5)", () => {
  it("engram mcp refuses it beside condition C7's tools and over --server", async () => {
    const c7 = await cli(["mcp", "--as", "person:dana", "--tools", "c7", "--retrieval", "index"]);
    expect(c7.code).toBe(2);
    expect(c7.err).toMatch(/condition C7's tools/);
    const served = await cli([
      "mcp",
      "--as",
      "person:dana",
      "--retrieval",
      "index",
      "--server",
      "http://127.0.0.1:9",
    ]);
    expect(served.code).toBe(2);
    expect(served.err).toMatch(/over --server give it to engram serve/);
  });

  it("engram mcp install carries it into the entry, refuses another value and refuses it over --server", async () => {
    const dir = await tempDir();
    const home = await tempDir();
    const at = { cwd: dir, home, env: { USERNAME: "Dana" } };
    const r = await cli(
      [
        "mcp",
        "install",
        "claude-code",
        "--no-skill",
        "--retrieval",
        "index",
        "--as",
        "person:dana",
      ],
      at,
    );
    expect(r.code, r.err).toBe(0);
    const args = (
      JSON.parse(readFileSync(join(dir, ".mcp.json"), "utf8")) as {
        mcpServers: { engram: { args: string[] } };
      }
    ).mcpServers.engram.args;
    expect(args[args.indexOf("--retrieval") + 1]).toBe("index");
    const other = await tempDir();
    const bad = await cli(
      ["mcp", "install", "claude-code", "--no-skill", "--retrieval", "bm25", "--as", "person:dana"],
      { ...at, cwd: other },
    );
    expect(bad.code).toBe(2);
    expect(bad.err).toMatch(/the one retrieval is index/);
    const served = await cli(
      [
        "mcp",
        "install",
        "claude-code",
        "--no-skill",
        "--server",
        "http://127.0.0.1:7313",
        "--retrieval",
        "index",
      ],
      { ...at, cwd: other },
    );
    expect(served.code).toBe(2);
    expect(served.err).toMatch(/--retrieval name the workspace/);
  });
});

describe("engram doctor's text index check (card GV5)", () => {
  it("skips with no log, says the index agrees with the projection, and warns when it does not", async () => {
    const dir = await tempDir();
    expect(checkTextIndex(target(join(dir, "none.db")))[0]).toBe("skip");
    const { db } = await adopted();
    const [status, detail] = checkTextIndex(target(db));
    expect(status, detail).toBe("ok");
    expect(detail).toMatch(/^4 rows, one per projected item; engram serve, mcp and guard use it/);
    // A row taken out behind the plane's back: the check warns and names a rebuild.
    let n = 0;
    const ws = openWorkspace({
      db,
      cwd: dir,
      home: dir,
      env: {},
      newId: () => testId(800_000 + ++n),
    });
    try {
      ws.open().db.exec("DELETE FROM item_text_rows WHERE n = (SELECT min(n) FROM item_text_rows)");
    } finally {
      ws.close();
    }
    const [warned, said] = checkTextIndex(target(db));
    expect(warned).toBe("warn");
    expect(said).toMatch(/1 projected item without a row, 0 rows of no projected item/);
  });

  it("is one of engram doctor's checks, in its JSON and so in engram_doctor's answer", async () => {
    const { db } = await adopted();
    const before = logEvents(db).length;
    const r = await cli(["doctor", "--db", db, "--json"], {
      doctorProbes: {
        "adapter mem0": async () => ["ok", "a fixture probe"],
        "adapter letta": async () => ["ok", "a fixture probe"],
        "adapter mcp-mem": async () => ["ok", "a fixture probe"],
      },
    });
    const checks = (JSON.parse(r.out) as { checks: { name: string; status: string }[] }).checks;
    expect(checks.find((c) => c.name === "text index")?.status).toBe("ok");
    // Read only: doctor appended nothing.
    expect(logEvents(db)).toHaveLength(before);
  });
});
