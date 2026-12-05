// Card TW21's CLI surface: `engram ingest scan | stage` beyond the acceptance
// test (packages/ingest/test/sessions.test.ts). The source cache is the
// person's data outside the log (the twin plan's rule 10): an offboarding,
// by `engram erase` and by POST /erase, deletes the person's folder and
// counts its files, and leaves another person's; a stage over a server is
// refused, since the cache must lie beside the log; a stage under a policy
// with no content guard warns; a second stage of the same prompts stages
// nothing. A temporary home, project, files store and SQLite log only.
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { connect } from "../src/connect.ts";
import type { Io } from "../src/run.ts";
import { cli, NOW, REPO, tempDir } from "./helpers.ts";

const SESSIONS = join(REPO, "fixtures/ingest/sessions");

async function place(logInDotEngram = true) {
  const home = await tempDir();
  const project = await tempDir();
  const db = logInDotEngram
    ? join(home, ".engram", "engram.db")
    : join(project, "logs", "engram.db");
  mkdirSync(join(home, ".engram"), { recursive: true });
  mkdirSync(join(project, "logs"), { recursive: true });
  const root = join(project, "mem");
  mkdirSync(root);
  const at = { home, cwd: project };
  const store = ["--root", root, "--db", db];
  const as = (who: string) => ["--owner", who];
  return { home, project, db, root, at, store, as, cache: join(home, ".engram", "ingest") };
}

describe("engram ingest stage", () => {
  it("keeps the allowed rows in the person's source cache, and a second stage writes nothing new", async () => {
    const p = await place();
    const first = await cli(
      ["ingest", "stage", join(SESSIONS, "pi"), ...p.store, ...p.as("dana")],
      p.at,
    );
    expect(first.code, first.out + first.err).toBe(0);
    expect(first.out).toContain("2 staged as candidates");
    expect(first.out).toContain("warning: the policy (preset.medium) turns no content guard on");
    expect(readdirSync(join(p.cache, "person%3Adana"))).toHaveLength(1);
    const again = await cli(
      ["ingest", "stage", join(SESSIONS, "pi"), ...p.store, ...p.as("dana"), "--json"],
      p.at,
    );
    expect(again.code).toBe(0);
    const report = JSON.parse(again.out);
    expect(report).toMatchObject({ staged: 0, skipped: { already_staged: 2 } });
  });

  it("is refused over a server, since the cache lies beside the log", async () => {
    const p = await place();
    const flag = await cli(
      ["ingest", "stage", SESSIONS, ...p.store, ...p.as("dana"), "--server", "http://127.0.0.1:9"],
      p.at,
    );
    expect(flag.code).toBe(2);
    expect(flag.err).toContain("runs on the machine that holds the log");
    const env = await cli(["ingest", "stage", SESSIONS, ...p.store, ...p.as("dana")], {
      ...p.at,
      env: { ENGRAM_SERVER_URL: "http://127.0.0.1:9" },
    });
    expect(env.code).toBe(2);
  });

  it("refuses a missing subcommand, no paths, an unknown format and a scope that is no person's", async () => {
    const p = await place();
    for (const args of [
      ["ingest"],
      ["ingest", "scan"],
      ["ingest", "scan", SESSIONS, "--format", "fax"],
      ["ingest", "stage", SESSIONS, ...p.store, ...p.as("dana"), "--scope", "team:x"],
      ["ingest", "stage", SESSIONS, ...p.store, ...p.as("dana"), "--min-chars", "0"],
    ]) {
      const r = await cli(args, p.at);
      expect(r.code, args.join(" ")).toBe(2);
    }
  });
});

describe("the source cache is erased with the person", () => {
  for (const inDotEngram of [true, false])
    it(`engram erase deletes the person's cache and no other's (log ${inDotEngram ? "in" : "outside"} .engram)`, async () => {
      const p = await place(inDotEngram);
      const cache = inDotEngram ? p.cache : join(p.home, ".engram", "ingest");
      for (const [who, source] of [
        ["dana", "pi"],
        ["dana", "claude-export"],
        ["bob", "codex"],
      ] as const) {
        const r = await cli(
          ["ingest", "stage", join(SESSIONS, source), ...p.store, ...p.as(who)],
          p.at,
        );
        expect(r.code, r.out).toBe(0);
      }
      expect(readdirSync(join(cache, "person%3Adana"))).toHaveLength(2);
      const erased = await cli(
        ["erase", "--person", "person:dana", ...p.store, ...p.as("dana"), "--json"],
        p.at,
      );
      expect(erased.code, erased.out + erased.err).toBe(0);
      expect(JSON.parse(erased.out).outside_log).toEqual({ ingest_cache_files: 2 });
      expect(existsSync(join(cache, "person%3Adana"))).toBe(false);
      expect(readdirSync(join(cache, "person%3Abob"))).toHaveLength(1);
    });

  it("POST /erase deletes it too, and says how many files", async () => {
    const p = await place();
    await cli(["ingest", "stage", join(SESSIONS, "pi"), ...p.store, ...p.as("dana")], p.at);
    const io: Io = {
      out: () => undefined,
      err: () => undefined,
      cwd: p.project,
      home: p.home,
      now: () => NOW,
      newId: (() => {
        let n = 0;
        return () => `01970000-0000-7000-8000-${String(++n).padStart(12, "0")}`;
      })(),
      env: {},
      nodeVersion: process.versions.node,
      repo: undefined,
    };
    const flags = { db: p.db, root: p.root, owner: "dana" };
    const conn = connect(
      io,
      flags,
      () => ({ ...flags, requireStore: true }),
      (ws) => ws.open(),
    );
    try {
      const answer = await conn.client.POST("/api/v1/erase", {
        body: {
          actor: {
            id: "person:dana",
            level: "person",
            memberships: ["person:dana"],
            source: "user",
          },
          person: "person:dana",
        },
      });
      expect(answer.response.status).toBe(200);
      expect(answer.data?.outside_log).toEqual({ ingest_cache_files: 1 });
    } finally {
      conn.close();
    }
    expect(existsSync(join(p.cache, "person%3Adana"))).toBe(false);
  });

  it("an erasure the plane denies deletes nothing of the cache", async () => {
    const p = await place();
    await cli(["ingest", "stage", join(SESSIONS, "pi"), ...p.store, ...p.as("dana")], p.at);
    const denied = await cli(
      ["erase", "--person", "person:dana", ...p.store, ...p.as("mallory")],
      p.at,
    );
    expect(denied.code).toBe(1);
    expect(readdirSync(join(p.cache, "person%3Adana"))).toHaveLength(1);
  });
});

describe("two sources with the same locators", () => {
  it("are told apart by their hash: each allowed row is cached once, under its own source", async () => {
    const p = await place();
    const a = join(p.project, "a");
    const b = join(p.project, "b");
    mkdirSync(a);
    mkdirSync(b);
    const head = { type: "session", version: 3, id: "s", timestamp: "2026-09-30T11:00:00.000Z" };
    const prompt = (text: string) => ({
      type: "message",
      id: "e001",
      parentId: null,
      timestamp: "2026-09-30T11:00:01.000Z",
      message: { role: "user", content: text },
    });
    writeFileSync(
      join(a, "s.jsonl"),
      `${JSON.stringify(head)}\n${JSON.stringify(prompt("The first session's own prompt."))}\n`,
    );
    writeFileSync(
      join(b, "s.jsonl"),
      `${JSON.stringify(head)}\n${JSON.stringify(prompt("The second session's own prompt."))}\n`,
    );
    const r = await cli(["ingest", "stage", a, b, ...p.store, ...p.as("dana"), "--json"], p.at);
    expect(r.code, r.out).toBe(0);
    const report = JSON.parse(r.out);
    expect(report.staged).toBe(2);
    expect(Object.keys(report.id_map)).toHaveLength(2);
    expect(readdirSync(join(p.cache, "person%3Adana"))).toHaveLength(2);
  });
});
