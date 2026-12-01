// Card OKP, ADR 0051: the operator key on the command line. `engram
// operator-key create` makes a key file outside the log's folder and any
// repository; every command that opens a workspace finds it by
// ENGRAM_OPERATOR_KEY, so a shred policy runs and seals; `engram operator-key
// rotate` rewraps every data key and the digest key under a new key in one
// transaction, records the rotation as an event and says what it does not
// remove; `engram doctor` names the provider and its key id, never the key.
// Every test works in temporary folders with an injected home and
// environment: no real key file, no real home.

import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { allEvents, loadPreset, openSqlite, operatorKeyReport } from "@engram/core";
import { describe, expect, it } from "vitest";
import { cli, tempDir } from "./helpers.ts";

const SECRET = "dana's locker code is 4812";
const ENV = "ENGRAM_OPERATOR_KEY";

async function shredPolicy(): Promise<string> {
  const path = join(await tempDir(), "shred.yaml");
  await writeFile(path, JSON.stringify({ ...loadPreset("medium"), erasure: { mode: "shred" } }));
  return path;
}

/** A home, a log, a store folder, a key folder and a shred policy, each its own temporary folder. */
async function places() {
  const home = await tempDir();
  const db = join(await tempDir(), "engram.db");
  const root = await tempDir();
  const keys = await tempDir();
  const policy = await shredPolicy();
  return { home, db, root, keys, policy };
}

const write = (p: Awaited<ReturnType<typeof places>>, content: string, ...more: string[]) => [
  "write",
  "--store",
  "files",
  "--root",
  p.root,
  "--owner",
  "dana",
  "--db",
  p.db,
  "--policy",
  p.policy,
  "--content",
  content,
  ...more,
];
const read = (p: Awaited<ReturnType<typeof places>>, policy?: string) => [
  "read",
  "locker",
  "--store",
  "files",
  "--root",
  p.root,
  "--owner",
  "dana",
  "--db",
  p.db,
  ...(policy ? ["--policy", policy] : []),
];

const keyOf = async (path: string) =>
  JSON.parse(await readFile(path, "utf8")) as { id: string; key: string };

describe("engram operator-key create", () => {
  it("writes a key file and prints its id and path, never the key", async () => {
    const p = await places();
    const out = join(p.keys, "operator.key");
    const made = await cli(["operator-key", "create", "--out", out], { home: p.home });
    expect(made.err).toBe("");
    expect(made.code).toBe(0);
    const file = await keyOf(out);
    expect(file.id).toMatch(/^ok-[0-9a-f]{16}$/);
    expect(made.out).toContain(file.id);
    expect(made.out).toContain(out);
    expect(made.out).not.toContain(file.key);
    expect(made.out).toContain(ENV);
    const json = await cli(["operator-key", "create", "--out", join(p.keys, "b.key"), "--json"], {
      home: p.home,
    });
    expect(JSON.parse(json.out)).toMatchObject({ path: join(p.keys, "b.key") });
    expect(json.out).not.toContain((await keyOf(join(p.keys, "b.key"))).key);
  });

  it("refuses an existing file, the log's folder and a repository, as usage, writing nothing", async () => {
    const p = await places();
    const out = join(p.keys, "operator.key");
    await cli(["operator-key", "create", "--out", out], { home: p.home });
    const before = await readFile(out, "utf8");
    const again = await cli(["operator-key", "create", "--out", out], { home: p.home });
    expect(again.code).toBe(2);
    expect(again.err).toMatch(/never overwritten/);
    expect(await readFile(out, "utf8")).toBe(before);
    const inLog = join(p.db, "..", "operator.key");
    const there = await cli(["operator-key", "create", "--out", inLog, "--db", p.db], {
      home: p.home,
    });
    expect(there.code).toBe(2);
    expect(there.err).toMatch(/the log's folder/);
    expect(existsSync(inLog)).toBe(false);
    // The default log's folder, under the home, too.
    const home = join(p.home, ".engram", "operator.key");
    const byDefault = await cli(["operator-key", "create", "--out", home], { home: p.home });
    expect(byDefault.code).toBe(2);
    expect(existsSync(home)).toBe(false);
    const repo = await tempDir();
    await mkdir(join(repo, ".git"));
    const inRepo = await cli(["operator-key", "create", "--out", join(repo, "op.key")], {
      home: p.home,
    });
    expect(inRepo.code).toBe(2);
    expect(inRepo.err).toMatch(/repository/);
    const none = await cli(["operator-key", "create"], { home: p.home });
    expect(none.code).toBe(2);
    expect(none.err).toMatch(/--out/);
  });
});

describe("a shred policy on the command line", () => {
  it("fails closed with a reason when no key is named, and nothing is created", async () => {
    const p = await places();
    const r = await cli(write(p, SECRET), { home: p.home });
    expect(r.code).toBe(2);
    expect(r.err).toMatch(/erasure.mode shred/);
    expect(r.err).toContain(ENV);
    expect(existsSync(p.db)).toBe(false);
  });

  it("with ENGRAM_OPERATOR_KEY, a write is sealed in the log and the store, and reads back", async () => {
    const p = await places();
    const key = join(p.keys, "op.key");
    await cli(["operator-key", "create", "--out", key], { home: p.home });
    const env = { [ENV]: key };
    const w = await cli(write(p, SECRET), { home: p.home, env });
    expect(w.err).toBe("");
    expect(w.code).toBe(0);
    const log = openSqlite(p.db);
    try {
      const bodies = log
        .prepare("SELECT body FROM events")
        .all()
        .map((r) => String(r.body))
        .join("\n");
      expect(bodies).toContain("engram:sealed:v1:");
      expect(bodies).not.toContain(SECRET);
      expect(operatorKeyReport(log).keks).toEqual([(await keyOf(key)).id]);
    } finally {
      log.close();
    }
    const r = await cli(read(p, p.policy), { home: p.home, env });
    expect(r.code).toBe(0);
    expect(r.out).toContain(SECRET);
    // Under the default policy the key is needed to open the log, and named it opens.
    const bare = await cli(read(p), { home: p.home });
    expect(bare.code).not.toBe(0);
    expect(bare.err).toContain(ENV);
    expect((await cli(read(p), { home: p.home, env })).out).toContain(SECRET);
  });
});

describe("engram operator-key rotate", () => {
  async function sealedLog() {
    const p = await places();
    const old = join(p.keys, "old.key");
    await cli(["operator-key", "create", "--out", old], { home: p.home });
    await cli(write(p, SECRET), { home: p.home, env: { [ENV]: old } });
    return { ...p, old, next: join(p.keys, "next.key") };
  }

  it("rewraps every key under a new one written to --out, records an event, and says what it does not remove", async () => {
    const p = await sealedLog();
    const oldId = (await keyOf(p.old)).id;
    const r = await cli(["operator-key", "rotate", "--db", p.db, "--out", p.next], {
      home: p.home,
      env: { [ENV]: p.old },
    });
    expect(r.err).toBe("");
    expect(r.code).toBe(0);
    const nextId = (await keyOf(p.next)).id;
    expect(r.out).toContain(`operator key ${oldId} retired`);
    expect(r.out).toContain(`1 data key and 1 digest key rewrapped under operator key ${nextId}`);
    expect(r.out).toMatch(/not removed/);
    expect(r.out).toMatch(/backup/);
    expect(r.out).toContain(p.old);
    expect(r.out).not.toContain((await keyOf(p.next)).key);
    expect(r.out).not.toContain((await keyOf(p.old)).key);
    const log = openSqlite(p.db);
    try {
      expect(operatorKeyReport(log).keks).toEqual([nextId]);
      const last = allEvents(log).at(-1);
      expect(last).toMatchObject({
        policy_id: "engram/keys/rotate-operator",
        actor: "operator",
        item_id: null,
      });
    } finally {
      log.close();
    }
    // The old key opens nothing now; the new one opens the log.
    const stale = await cli(read(p, p.policy), { home: p.home, env: { [ENV]: p.old } });
    expect(stale.code).not.toBe(0);
    expect(stale.err).toContain(nextId);
    const fresh = await cli(read(p, p.policy), { home: p.home, env: { [ENV]: p.next } });
    expect(fresh.code).toBe(0);
    expect(fresh.out).toContain(SECRET);
  });

  it("names the current key by --operator-key as well, and answers --json", async () => {
    const p = await sealedLog();
    const r = await cli(
      ["operator-key", "rotate", "--db", p.db, "--operator-key", p.old, "--out", p.next, "--json"],
      { home: p.home },
    );
    expect(r.code).toBe(0);
    const json = JSON.parse(r.out) as Record<string, unknown>;
    expect(json).toMatchObject({
      from: (await keyOf(p.old)).id,
      to: (await keyOf(p.next)).id,
      out: p.next,
      data_keys: [{ scope: "person:dana", version: 1 }],
    });
    expect((json.not_removed as string[]).length).toBeGreaterThan(0);
  });

  it("refuses without the current key, without --out, or with a stale key, leaving no new key file", async () => {
    const p = await sealedLog();
    const noKey = await cli(["operator-key", "rotate", "--db", p.db, "--out", p.next], {
      home: p.home,
    });
    expect(noKey.code).toBe(2);
    expect(noKey.err).toContain(ENV);
    const noOut = await cli(["operator-key", "rotate", "--db", p.db], {
      home: p.home,
      env: { [ENV]: p.old },
    });
    expect(noOut.code).toBe(2);
    expect(noOut.err).toMatch(/--out/);
    expect(existsSync(p.next)).toBe(false);
    await cli(["operator-key", "rotate", "--db", p.db, "--out", p.next], {
      home: p.home,
      env: { [ENV]: p.old },
    });
    const third = join(p.keys, "third.key");
    const stale = await cli(["operator-key", "rotate", "--db", p.db, "--out", third], {
      home: p.home,
      env: { [ENV]: p.old },
    });
    expect(stale.code).toBe(1);
    expect(stale.err).toContain((await keyOf(p.next)).id);
    expect(existsSync(third)).toBe(false);
    const missing = await cli(
      ["operator-key", "rotate", "--db", join(await tempDir(), "none.db"), "--out", third],
      { home: p.home, env: { [ENV]: p.next } },
    );
    expect(missing.code).toBe(1);
    expect(existsSync(third)).toBe(false);
  });
});

describe("engram doctor and the operator key", () => {
  const check = (out: string) =>
    (JSON.parse(out) as { checks: { name: string; status: string; detail: string }[] }).checks.find(
      (c) => c.name === "operator key",
    );

  it("says none is configured when no key is named and the log holds no wrapped key", async () => {
    const p = await places();
    const r = await cli(["doctor", "--db", p.db, "--json"], { home: p.home });
    expect(check(r.out)).toMatchObject({ status: "ok" });
    expect(check(r.out)?.detail).toMatch(/none configured/);
  });

  it("names the key's id and the log's keys under it, never the key", async () => {
    const p = await places();
    const key = join(p.keys, "op.key");
    await cli(["operator-key", "create", "--out", key], { home: p.home });
    await cli(write(p, SECRET), { home: p.home, env: { [ENV]: key } });
    const r = await cli(["doctor", "--db", p.db, "--json"], { home: p.home, env: { [ENV]: key } });
    const c = check(r.out);
    expect(c?.status).toBe("ok");
    expect(c?.detail).toContain((await keyOf(key)).id);
    expect(c?.detail).toMatch(/1 live data key/);
    expect(r.out).not.toContain((await keyOf(key)).key);
    // Without it named, a log holding wrapped keys fails the check, naming the variable.
    const bare = await cli(["doctor", "--db", p.db, "--json"], { home: p.home });
    expect(check(bare.out)).toMatchObject({ status: "fail" });
    expect(check(bare.out)?.detail).toContain(ENV);
    // A key the log's keys are not under fails it, naming both ids.
    const other = join(p.keys, "other.key");
    await cli(["operator-key", "create", "--out", other], { home: p.home });
    const wrong = await cli(["doctor", "--db", p.db, "--json"], {
      home: p.home,
      env: { [ENV]: other },
    });
    expect(check(wrong.out)).toMatchObject({ status: "fail" });
    expect(check(wrong.out)?.detail).toContain((await keyOf(key)).id);
    expect(check(wrong.out)?.detail).toContain((await keyOf(other)).id);
  });

  it("fails when the policy shreds and no key is named, and reports a key file it cannot use", async () => {
    const p = await places();
    const r = await cli(["doctor", "--db", p.db, "--policy", p.policy, "--json"], {
      home: p.home,
    });
    expect(check(r.out)).toMatchObject({ status: "fail" });
    const bad = join(p.keys, "bad.key");
    await writeFile(bad, "not a key");
    const b = await cli(["doctor", "--db", p.db, "--json"], { home: p.home, env: { [ENV]: bad } });
    expect(check(b.out)).toMatchObject({ status: "fail" });
    expect(check(b.out)?.detail).toMatch(/not an Engram operator key file/);
  });
});
