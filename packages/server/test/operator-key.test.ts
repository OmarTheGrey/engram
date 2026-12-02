// Card OKP, ADR 0051: the operator key provider every surface opened through
// the shared opener uses. The key lives in a file the operator holds outside
// the log's folder and any repository, named by ENGRAM_OPERATOR_KEY (or a
// command's flag); the opener loads it only under erasure.mode shred or when
// the log already holds a key wrapped under it, and without it a shred
// policy fails closed with a reason. Every test works in fresh temporary
// folders with an injected home and environment: no real key file, no real
// home.
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type Actor,
  allEvents,
  dataKeyAad,
  dataKeyState,
  ensureDataKey,
  loadPreset,
  type MemoryItem,
  migrate,
  openDataKey,
  openSqlite,
  operatorKeyReport,
  readDigestKeyring,
  rotateOperatorKey,
  sealsStore,
  shredDataKeys,
} from "@engram/core";
import { describe, expect, test } from "vitest";
import {
  createOperatorKeyFile,
  loadOperatorKey,
  OPERATOR_KEY_ENV,
  OperatorKeyFileError,
  operatorKeyPath,
  operatorKeyProvider,
} from "../src/operator-key.ts";
import { openWorkspace } from "../src/workspace.ts";
import { id } from "./helpers.ts";

const AT = "2026-12-01T12:00:00.000Z";
const LATER = "2026-12-01T13:00:00.000Z";
const DANA: Actor = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana"],
  source: "user",
};
const SECRET = "dana's locker code is 4812";

const temp = (what: string) => mkdtempSync(join(tmpdir(), `engram-okp-${what}-`));

const note = (n: number, content: string): MemoryItem =>
  ({
    id: id(900 + n),
    class: "semantic",
    scope: "person:dana",
    owner: "person:dana",
    content,
    provenance: {
      kind: "user",
      ref: "doc/1",
      hash: `sha256:${"0".repeat(64)}`,
      actor: "person:dana",
    },
    confidence: 0.9,
    valid_from: AT,
    valid_to: null,
    ttl: null,
    grants: [],
    version: 1,
    lineage: [],
    status: "active",
    store_ref: null,
    schema_version: 1,
  }) as MemoryItem;

/** A policy file: the medium preset with erasure.mode shred. */
function shredPolicy(dir: string): string {
  const path = join(dir, "shred.yaml");
  writeFileSync(path, JSON.stringify({ ...loadPreset("medium"), erasure: { mode: "shred" } }));
  return path;
}

/** A home, a store folder, a key folder and a log path, each its own temporary folder. */
function places() {
  const home = temp("home");
  const root = temp("root");
  const keys = temp("keys");
  const db = join(temp("log"), "engram.db");
  return { home, root, keys, db };
}

describe("the operator key file", () => {
  test("create writes a key the loader opens, named by an id derived from it; it never overwrites a file", () => {
    const { keys } = places();
    const path = join(keys, "operator.key");
    const made = createOperatorKeyFile(path);
    expect(made.id).toMatch(/^ok-[0-9a-f]{16}$/);
    const key = loadOperatorKey(path);
    expect(key.kek).toBe(made.id);
    expect(key.alg).toBe("aes-256-gcm");
    expect(key.path).toBe(path);
    const text = readFileSync(path, "utf8");
    expect(JSON.parse(text)).toMatchObject({ format: "engram.operator-key.v1", id: made.id });
    expect(() => createOperatorKeyFile(path)).toThrow(OperatorKeyFileError);
    expect(readFileSync(path, "utf8")).toBe(text);
    // Two keys made apart differ, and so do their ids.
    expect(createOperatorKeyFile(join(keys, "second.key")).id).not.toBe(made.id);
  });

  test("the provider draws a fresh nonce per wrap, opens only under its own id, and binds the associated data", () => {
    const { keys } = places();
    const p = loadOperatorKey(createOperatorKeyFile(join(keys, "op.key")).path);
    const key = p.newDataKey();
    expect(key).toHaveLength(32);
    const aad = dataKeyAad("person:dana", 1);
    const a = p.wrap(key, aad);
    const b = p.wrap(key, aad);
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(false);
    expect(Buffer.from(a.subarray(0, 12)).equals(Buffer.from(b.subarray(0, 12)))).toBe(false);
    expect(p.unwrap(a, aad, p.kek)).toEqual(key);
    expect(() => p.unwrap(a, aad, "ok-0000000000000000")).toThrow(/not the operator key loaded/);
    expect(() => p.unwrap(a, dataKeyAad("person:dana", 2), p.kek)).toThrow();
    const edited = new Uint8Array(a);
    edited[20] = (edited[20] ?? 0) ^ 1;
    expect(() => p.unwrap(edited, aad, p.kek)).toThrow();
    // Core keeps a data key under it on a log.
    const db = openSqlite(":memory:");
    migrate(db);
    const made = ensureDataKey(db, p, "person:dana", AT);
    expect(openDataKey(db, p, "person:dana")?.key).toEqual(made.key);
    expect(dataKeyState(db, "person:dana")).toMatchObject({ kek: p.kek, alg: "aes-256-gcm" });
    db.close();
  });

  test("the loader refuses an edited, truncated or foreign file, with a reason and never the key", () => {
    const { keys } = places();
    const path = createOperatorKeyFile(join(keys, "op.key")).path;
    const body = JSON.parse(readFileSync(path, "utf8")) as Record<string, string>;
    const write = (name: string, value: unknown) => {
      const p = join(keys, name);
      writeFileSync(p, typeof value === "string" ? value : JSON.stringify(value));
      return p;
    };
    const cases: [string, unknown, RegExp][] = [
      ["id.key", { ...body, id: "ok-0000000000000000" }, /does not match its key/],
      ["format.key", { ...body, format: "other" }, /not an Engram operator key file/],
      ["alg.key", { ...body, alg: "aes-128-gcm" }, /aes-256-gcm/],
      ["short.key", { ...body, key: Buffer.alloc(16).toString("base64") }, /32 bytes/],
      ["text.key", "not json", /not an Engram operator key file/],
    ];
    for (const [name, value, reason] of cases) {
      let error: unknown;
      try {
        loadOperatorKey(write(name, value));
      } catch (e) {
        error = e;
      }
      expect(error, name).toBeInstanceOf(OperatorKeyFileError);
      expect(String(error), name).toMatch(reason);
      expect(String(error), name).not.toContain(body.key);
    }
    expect(() => loadOperatorKey(join(keys, "missing.key"))).toThrow(/cannot be read/);
  });

  test("a key file is refused inside the log's folder and inside a repository", () => {
    const { db } = places();
    const logDir = join(db, "..");
    expect(() => createOperatorKeyFile(join(logDir, "op.key"), { logPath: db })).toThrow(
      /the log's folder/,
    );
    expect(() => createOperatorKeyFile(join(logDir, "keys", "op.key"), { logPath: db })).toThrow(
      /the log's folder/,
    );
    expect(existsSync(join(logDir, "op.key"))).toBe(false);
    // Made elsewhere and moved there, it is refused on load too.
    const { keys } = places();
    const made = createOperatorKeyFile(join(keys, "op.key"));
    writeFileSync(join(logDir, "moved.key"), readFileSync(made.path));
    expect(() => loadOperatorKey(join(logDir, "moved.key"), { logPath: db })).toThrow(
      /the log's folder/,
    );
    const repo = temp("repo");
    mkdirSync(join(repo, ".git"));
    mkdirSync(join(repo, "config"));
    expect(() => createOperatorKeyFile(join(repo, "config", "op.key"))).toThrow(/repository/);
    writeFileSync(join(repo, "config", "op.key"), readFileSync(made.path));
    expect(() => loadOperatorKey(join(repo, "config", "op.key"))).toThrow(/repository/);
  });

  test("a key file reached through a linked folder into the log's folder or a repository is refused (review OKP-4)", () => {
    const { db, keys } = places();
    const logDir = join(db, "..");
    mkdirSync(join(logDir, "keys"));
    // A junction on Windows needs no privilege; a symbolic link elsewhere.
    const link = join(temp("links"), "keys");
    symlinkSync(join(logDir, "keys"), link, process.platform === "win32" ? "junction" : "dir");
    expect(() => createOperatorKeyFile(join(link, "op.key"), { logPath: db })).toThrow(
      /the log's folder/,
    );
    expect(existsSync(join(logDir, "keys", "op.key"))).toBe(false);
    const made = createOperatorKeyFile(join(keys, "op.key"));
    writeFileSync(join(logDir, "keys", "moved.key"), readFileSync(made.path));
    expect(() => loadOperatorKey(join(link, "moved.key"), { logPath: db })).toThrow(
      /the log's folder/,
    );
    // A linked folder into a repository.
    const repo = temp("repo");
    mkdirSync(join(repo, ".git"));
    mkdirSync(join(repo, "config"));
    const intoRepo = join(temp("links"), "config");
    symlinkSync(join(repo, "config"), intoRepo, process.platform === "win32" ? "junction" : "dir");
    expect(() => createOperatorKeyFile(join(intoRepo, "op.key"))).toThrow(/repository/);
  });

  test.skipIf(process.platform === "win32")(
    "a key file that is itself a link to a file in the log's folder is refused",
    () => {
      const { db, keys } = places();
      const made = createOperatorKeyFile(join(keys, "op.key"));
      const inside = join(db, "..", "op.key");
      writeFileSync(inside, readFileSync(made.path), { mode: 0o600 });
      const link = join(temp("links"), "op.key");
      symlinkSync(inside, link, "file");
      expect(() => loadOperatorKey(link, { logPath: db })).toThrow(/the log's folder/);
    },
  );

  test("the log's folder is compared without case where the file system ignores it (Windows, macOS)", () => {
    const base = temp("case");
    // Neither folder exists yet, so each keeps the case it was given.
    const db = join(base, "LogDir", "engram.db");
    expect(() =>
      createOperatorKeyFile(join(base, "logdir", "op.key"), { logPath: db, platform: "darwin" }),
    ).toThrow(/the log's folder/);
    expect(() =>
      createOperatorKeyFile(join(base, "logdir", "op.key"), { logPath: db, platform: "win32" }),
    ).toThrow(/the log's folder/);
    // A case-sensitive file system (Linux) treats them as two folders.
    expect(
      createOperatorKeyFile(join(base, "logdir", "op.key"), { logPath: db, platform: "linux" }).id,
    ).toMatch(/^ok-/);
  });

  test("on POSIX a key file others may read is refused", () => {
    const { keys } = places();
    const path = createOperatorKeyFile(join(keys, "op.key")).path;
    chmodSync(path, 0o644);
    // On Windows the mode reads 0o666 whatever was asked; judged as Linux, it is refused.
    expect(() => loadOperatorKey(path, { platform: "linux" })).toThrow(/others can read/);
    if (process.platform === "win32") expect(loadOperatorKey(path).kek).toMatch(/^ok-/);
  });

  test.skipIf(process.platform === "win32")(
    "on POSIX create makes a file only its owner can read",
    () => {
      const { keys } = places();
      const path = createOperatorKeyFile(join(keys, "op.key")).path;
      expect(loadOperatorKey(path, { platform: "linux" }).kek).toMatch(/^ok-/);
    },
  );

  test("the path comes from the flag, else the environment, read against the working folder", () => {
    const cwd = temp("cwd");
    expect(operatorKeyPath(undefined, {}, cwd)).toBeUndefined();
    expect(operatorKeyPath(undefined, { [OPERATOR_KEY_ENV]: "" }, cwd)).toBeUndefined();
    expect(operatorKeyPath(undefined, { [OPERATOR_KEY_ENV]: "a.key" }, cwd)).toBe(
      join(cwd, "a.key"),
    );
    expect(operatorKeyPath("b.key", { [OPERATOR_KEY_ENV]: "a.key" }, cwd)).toBe(join(cwd, "b.key"));
  });

  test("an in-memory provider over given bytes is what the file provider is", () => {
    const key = new Uint8Array(32).fill(3);
    const p = operatorKeyProvider(key);
    const q = operatorKeyProvider(new Uint8Array(32).fill(3));
    expect(p.kek).toBe(q.kek);
    const aad = dataKeyAad("person:dana", 1);
    expect(q.unwrap(p.wrap(key, aad), aad, p.kek)).toEqual(key);
    expect(() => operatorKeyProvider(new Uint8Array(31))).toThrow(OperatorKeyFileError);
  });

  test("create syncs the file, and on POSIX its folder, before it returns; a failed sync leaves no file (review OKP-2)", () => {
    const { keys } = places();
    const path = join(keys, "op.key");
    const synced: number[] = [];
    let seen = "";
    const made = createOperatorKeyFile(path, {}, undefined, {
      fsync: (fd) => {
        // The bytes are written by the time the file is synced.
        if (synced.length === 0) seen = readFileSync(path, "utf8");
        synced.push(fd);
      },
    });
    expect(synced).toHaveLength(process.platform === "win32" ? 1 : 2);
    expect(JSON.parse(seen)).toMatchObject({ id: made.id });
    expect(loadOperatorKey(path).kek).toBe(made.id);
    const failing = join(keys, "failing.key");
    expect(() =>
      createOperatorKeyFile(failing, {}, undefined, {
        fsync: () => {
          throw new Error("EIO: the disk went away");
        },
      }),
    ).toThrow(/could not be written and synced to disk: EIO/);
    expect(existsSync(failing)).toBe(false);
  });
});

describe("the shared opener and the operator key", () => {
  let n = 0;
  const newId = () => id(++n);

  test("under shred with no key named, the opener refuses with a reason and creates no log", () => {
    const { home, root, db } = places();
    const policy = shredPolicy(temp("policy"));
    expect(() =>
      openWorkspace({ db, policy, root, owner: "dana", cwd: home, home, env: {}, newId }),
    ).toThrow(new RegExp(`erasure.mode shred.*${OPERATOR_KEY_ENV}`));
    expect(existsSync(db)).toBe(false);
  });

  test("under shred with the key named, a person scope's content is sealed in the log and in the files store, and reads back", async () => {
    const { home, root, keys, db } = places();
    const policy = shredPolicy(temp("policy"));
    const key = createOperatorKeyFile(join(keys, "op.key"));
    const env = { [OPERATOR_KEY_ENV]: key.path };
    const ws = openWorkspace({ db, policy, root, owner: "dana", cwd: home, home, env, newId });
    try {
      expect(ws.keyProvider()?.kek).toBe(key.id);
      expect(sealsStore(ws.store?.adapter ?? {})).toBe(true);
      const written = await ws.plane.write(DANA, note(1, SECRET), AT);
      expect(written.event.decision).toBe("allow");
      const raw = ws.open().db;
      const bodies = raw
        .prepare("SELECT body FROM events")
        .all()
        .map((r) => String(r.body));
      expect(bodies.some((b) => b.includes("engram:sealed:v1:"))).toBe(true);
      expect(bodies.some((b) => b.includes(SECRET))).toBe(false);
      expect(dataKeyState(raw, "person:dana")).toMatchObject({ state: "live", kek: key.id });
      expect(operatorKeyReport(raw)).toMatchObject({ keks: [key.id], wrappedDigestKeys: 1 });
      const files = (await import("node:fs"))
        .readdirSync(root, { recursive: true })
        .map(String)
        .filter((f) => f.endsWith(".md"));
      expect(files.length).toBeGreaterThan(0);
      for (const f of files) expect(readFileSync(join(root, f), "utf8")).not.toContain(SECRET);
      const read = await ws.plane.read(DANA, { text: "locker", at: LATER });
      expect(read.items.map((i) => i.content)).toContain(SECRET);
    } finally {
      ws.close();
    }
  });

  test("under shred a Letta store is wrapped in its sealing wrapper too, and the MCP memory file is not (card ERASE-RES's wrappers)", async () => {
    const { home, keys, db } = places();
    const policy = shredPolicy(temp("policy"));
    const key = createOperatorKeyFile(join(keys, "op.key"));
    const env = { [OPERATOR_KEY_ENV]: key.path };
    const repo = temp("letta");
    const letta = openWorkspace({
      db,
      policy,
      store: "letta",
      root: repo,
      owner: "dana",
      cwd: home,
      home,
      env,
      newId,
    });
    try {
      expect(sealsStore(letta.store?.adapter ?? {})).toBe(true);
      const written = await letta.plane.write(DANA, note(3, SECRET), AT);
      expect(written.event.decision).toBe("allow");
      const files = readdirSync(repo, { recursive: true })
        .map(String)
        .filter((f) => !f.startsWith(".git") && f.endsWith(".md"));
      expect(files.length).toBeGreaterThan(0);
      for (const f of files) expect(readFileSync(join(repo, f), "utf8")).not.toContain(SECRET);
      const read = await letta.plane.read(DANA, { text: "locker", at: LATER });
      expect(read.items.map((i) => i.content)).toContain(SECRET);
    } finally {
      letta.close();
    }
    const mcp = openWorkspace({
      db: join(temp("log"), "engram.db"),
      policy,
      store: "mcp-memory",
      root: join(temp("mcp"), "memory.jsonl"),
      owner: "dana",
      cwd: home,
      home,
      env,
      newId,
    });
    try {
      expect(sealsStore(mcp.store?.adapter ?? {})).toBe(false);
    } finally {
      mcp.close();
    }
  });

  test("under redaction the key is never read while the log holds no wrapped key", () => {
    const { home, db } = places();
    const env = { [OPERATOR_KEY_ENV]: join(temp("keys"), "missing.key") };
    const ws = openWorkspace({ db, cwd: home, home, env, newId });
    try {
      ws.open();
      expect(ws.keyProvider()).toBeUndefined();
      expect(readDigestKeyring(ws.open().db)?.current.key).toHaveLength(32);
    } finally {
      ws.close();
    }
  });

  test("a log that holds wrapped keys opens under redaction with the key, and fails closed with a reason without it", async () => {
    const { home, root, keys, db } = places();
    const key = createOperatorKeyFile(join(keys, "op.key"));
    const env = { [OPERATOR_KEY_ENV]: key.path };
    const policy = shredPolicy(temp("policy"));
    const first = openWorkspace({ db, policy, root, owner: "dana", cwd: home, home, env, newId });
    await first.plane.write(DANA, note(2, SECRET), AT);
    first.close();
    // Redaction (the default policy), the key named: the sealed content opens.
    const again = openWorkspace({ db, cwd: home, home, env, newId });
    try {
      again.open();
      expect(again.keyProvider()?.kek).toBe(key.id);
      const read = await again.plane.read(DANA, { text: "locker", at: LATER });
      expect(read.items.map((i) => i.content)).toContain(SECRET);
    } finally {
      again.close();
    }
    // No key named: the wrapped digest key cannot open, and the reason names the variable.
    const bare = openWorkspace({ db, cwd: home, home, env: {}, newId });
    try {
      expect(() => bare.open()).toThrow(new RegExp(OPERATOR_KEY_ENV));
    } finally {
      bare.close();
    }
  });

  test("after a rotation the old key file opens nothing: the opener refuses it, naming both keys", () => {
    const { home, keys, db } = places();
    const old = createOperatorKeyFile(join(keys, "old.key"));
    const next = createOperatorKeyFile(join(keys, "next.key"));
    const env = { [OPERATOR_KEY_ENV]: old.path };
    const policy = shredPolicy(temp("policy"));
    // The log is first opened under redaction, so its digest key is held
    // unwrapped: only the data keys say which operator key is current.
    openWorkspace({ db, cwd: home, home, env: {}, newId }).open().db.close();
    const ws = openWorkspace({ db, policy, cwd: home, home, env, newId });
    const raw = ws.open().db;
    expect(operatorKeyReport(raw).plainDigestKeys).toBe(1);
    ensureDataKey(raw, ws.keyProvider() as never, "person:dana", AT);
    rotateOperatorKey(raw, loadOperatorKey(old.path), loadOperatorKey(next.path), {
      actor: "operator",
      at: LATER,
      id: newId(),
    });
    expect(allEvents(raw).at(-1)?.policy_id).toBe("engram/keys/rotate-operator");
    ws.close();
    expect(() => openWorkspace({ db, policy, cwd: home, home, env, newId })).toThrow(
      new RegExp(`${next.id}.*${old.id}`),
    );
    const now = openWorkspace({
      db,
      policy,
      cwd: home,
      home,
      env: { [OPERATOR_KEY_ENV]: next.path },
      newId,
    });
    try {
      expect(now.keyProvider()?.kek).toBe(next.id);
    } finally {
      now.close();
    }
  });

  test("after a rotation that found no live key, the opener under shred still refuses the old key file (review OKP-1)", () => {
    const { home, keys, db } = places();
    // Opened first under redaction: the digest key is held unwrapped.
    openWorkspace({ db, cwd: home, home, env: {}, newId }).open().db.close();
    const old = createOperatorKeyFile(join(keys, "old.key"));
    const next = createOperatorKeyFile(join(keys, "next.key"));
    const raw = openSqlite(db);
    ensureDataKey(raw, loadOperatorKey(old.path), "person:alice", AT);
    shredDataKeys(raw, "person:alice", AT);
    rotateOperatorKey(raw, loadOperatorKey(old.path), loadOperatorKey(next.path), {
      actor: "operator",
      at: LATER,
      id: newId(),
    });
    expect(operatorKeyReport(raw).keks).toEqual([]);
    raw.close();
    const policy = shredPolicy(temp("policy"));
    expect(() =>
      openWorkspace({ db, policy, cwd: home, home, env: { [OPERATOR_KEY_ENV]: old.path }, newId }),
    ).toThrow(new RegExp(`${old.id} was retired.*${OPERATOR_KEY_ENV}`));
    const now = openWorkspace({
      db,
      policy,
      cwd: home,
      home,
      env: { [OPERATOR_KEY_ENV]: next.path },
      newId,
    });
    try {
      expect(now.keyProvider()?.kek).toBe(next.id);
    } finally {
      now.close();
    }
  });

  test("a log holding wrapped data keys beside an unwrapped digest key still needs the key named", () => {
    const { home, keys, db } = places();
    openWorkspace({ db, cwd: home, home, env: {}, newId }).open().db.close();
    const key = createOperatorKeyFile(join(keys, "op.key"));
    const raw = openSqlite(db);
    ensureDataKey(raw, loadOperatorKey(key.path), "person:dana", AT);
    raw.close();
    const bare = openWorkspace({ db, cwd: home, home, env: {}, newId });
    try {
      expect(() => bare.open()).toThrow(new RegExp(`${key.id}.*${OPERATOR_KEY_ENV}`));
    } finally {
      bare.close();
    }
    const named = openWorkspace({
      db,
      cwd: home,
      home,
      env: { [OPERATOR_KEY_ENV]: key.path },
      newId,
    });
    try {
      named.open();
      expect(named.keyProvider()?.kek).toBe(key.id);
    } finally {
      named.close();
    }
  });

  test("a key file inside the log's folder is refused by the opener", () => {
    const { home, db } = places();
    const policy = shredPolicy(temp("policy"));
    const { keys } = places();
    const made = createOperatorKeyFile(join(keys, "op.key"));
    const inside = join(db, "..", "op.key");
    writeFileSync(inside, readFileSync(made.path));
    expect(() =>
      openWorkspace({ db, policy, cwd: home, home, env: { [OPERATOR_KEY_ENV]: inside }, newId }),
    ).toThrow(/the log's folder/);
  });
});
