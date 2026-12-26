// Card GV32b, shown offline: a workspace's policy file and key file are each
// edited between two starts of `engram serve`; `engram policy history` lists
// both changes, the policy's with its old and new sha256, and `engram log
// verify` stays OK under a checkpoint kept outside the log. No model, no
// network beyond loopback.
import { createHash, createPrivateKey, createPublicKey } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { openSqlite } from "@engram/core";
import { describe, expect, it } from "vitest";
import { type PolicyHistory, policyHistoryLines } from "../src/format.ts";
import { REGISTRY, type Values } from "../src/registry.ts";
import { run } from "../src/run.ts";
import { cli, HOME, logEvents, NOW, tempDir, testId } from "./helpers.ts";

const EXPIRES = "2027-06-01T00:00:00.000Z";

/** An Ed25519 key pair in PEM files, from a fixed seed (no randomness in the test). */
function signingKeys(dir: string, seed: string) {
  const raw = createHash("sha256").update(seed).digest();
  const der = Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), raw]);
  const privateKey = createPrivateKey({ key: der, format: "der", type: "pkcs8" });
  const priv = join(dir, `${seed}.key.pem`);
  const pub = join(dir, `${seed}.pub.pem`);
  writeFileSync(priv, privateKey.export({ type: "pkcs8", format: "pem" }));
  writeFileSync(pub, createPublicKey(privateKey).export({ type: "spki", format: "pem" }));
  return { priv, pub };
}

/** One start of a served surface on the workspace, stopped once it listens; its output. */
async function startOnce(
  argv: string[],
  ready: string,
  base: number,
): Promise<{ code: number; out: string }> {
  const stop = new AbortController();
  let out = "";
  let n = 0;
  const running = run(argv, {
    out: (s) => {
      out += s;
    },
    err: (s) => {
      out += s;
    },
    cwd: HOME,
    home: HOME,
    now: () => NOW,
    newId: () => testId(base + ++n),
    env: {},
    nodeVersion: process.versions.node,
    repo: undefined,
    stop: stop.signal,
  });
  for (let i = 0; i < 400 && !out.includes(ready); i++)
    await new Promise((done) => setTimeout(done, 25));
  stop.abort();
  return { code: await running, out };
}

const serveOnce = (args: string[], base: number) =>
  startOnce(["serve", "--port", "0", ...args], "listening on", base);

const sha256Of = (text: string) => /sha256 ([0-9a-f]{64}) -> ([0-9a-f]{64})/.exec(text);

describe("engram policy history, shown on a fixture workspace (card GV32b)", () => {
  it("lists a policy file edit and a key file edit made between two starts, and log verify stays OK", async () => {
    const dir = await tempDir();
    const db = join(dir, "engram.db");
    const keys = join(dir, "keys.json");
    const policyFile = join(dir, "policy.yaml");
    // The workspace's policy file: the medium preset as engram policy prints it.
    const printed = await cli(["policy", "--policy", "medium"]);
    expect(printed.code).toBe(0);
    writeFileSync(policyFile, printed.out);
    const made = await cli([
      ...["key", "create", "--keys", keys, "--as", "person:dana", "--member", "person:dana"],
      ...["--source", "user", "--expires", EXPIRES],
    ]);
    expect(made.code).toBe(0);
    const flags = ["--keys", keys, "--db", db, "--policy", policyFile];

    // The first start takes the policy and the memberships as the baseline: no event.
    const first = await serveOnce(flags, 950_000);
    expect(first.code).toBe(0);
    expect(first.out).not.toContain("recorded a policy change");
    expect(first.out).not.toContain("membership change");
    expect(logEvents(db).filter((e) => e.op === "gate")).toEqual([]);

    // The operator edits both files: the policy's version, and a key for an auditor.
    const policyBefore = readFileSync(policyFile, "utf8");
    const edited = policyBefore.replace(/^version: 1$/m, "version: 2");
    expect(edited).not.toBe(policyBefore);
    writeFileSync(policyFile, edited);
    const audit = await cli([
      ...["key", "create", "--keys", keys, "--as", "person:ida", "--member", "role:audit"],
      ...["--source", "user", "--expires", EXPIRES],
    ]);
    expect(audit.code).toBe(0);

    const second = await serveOnce(flags, 960_000);
    expect(second.code).toBe(0);
    expect(second.out).toMatch(/recorded a policy change at seq \d+ \(engram policy history\)/);
    expect(second.out).toContain("recorded 1 membership change (engram policy history)");
    // Both events name the process principal, never a key or the files.
    const gates = logEvents(db).filter((e) => e.op === "gate");
    expect(gates.map((e) => e.policy_id)).toEqual([
      "engram/policy/change",
      "engram/membership/change",
    ]);
    expect(new Set(gates.map((e) => e.actor))).toEqual(new Set(["process:engram"]));
    for (const e of gates) {
      expect(e.reason).not.toContain(keys);
      expect(e.reason).not.toContain(policyFile);
      expect(e.reason).not.toMatch(/egk_|engram_[a-z]+_[A-Za-z0-9]{16,}/);
    }

    // The auditor sees both changes, the policy's with its old and new sha256.
    const history = await cli([
      ...["policy", "history", "--db", db, "--policy", policyFile],
      ...["--as", "person:ida", "--member", "role:audit"],
    ]);
    expect(history.err).toBe("");
    expect(history.code).toBe(0);
    expect(history.out).toContain(
      "2 changes, shown to person:ida as an auditor (a member of role:audit)",
    );
    expect(history.out).toContain("recorded by process:engram: policy preset.medium v2");
    const moved = sha256Of(history.out);
    expect(moved).not.toBeNull();
    expect(moved?.[1]).not.toBe(moved?.[2]);
    expect(history.out).toContain("memberships of person:ida (key file)");
    expect(history.out).toContain("added role:audit; removed nothing");
    // The same as JSON: the head is the new policy, recorded at the change's seq.
    const json = JSON.parse(
      (
        await cli([
          ...["policy", "history", "--db", db, "--policy", policyFile, "--json"],
          ...["--as", "person:ida", "--member", "role:audit"],
        ])
      ).out,
    );
    expect(json.policy).toEqual({ sha256: moved?.[2], seq: gates[0]?.seq });
    // Every event the second start appended names the new policy's sha256.
    expect(gates.every((e) => e.policy_sha256 === moved?.[2])).toBe(true);
    // Dana, no auditor, sees no change of her own.
    const dana = await cli([
      ...["policy", "history", "--db", db, "--policy", policyFile, "--owner", "dana"],
    ]);
    expect(dana.code).toBe(0);
    expect(dana.out).toContain("0 changes of person:dana's own memberships");

    // The chain holds: a checkpoint kept outside the log, signed and pinned, verifies OK.
    const { priv, pub } = signingKeys(dir, "gv32b operator");
    const cp = join(dir, "checkpoint.txt");
    const signed = await cli(["log", "checkpoint", "--db", db, "--key", priv, "--out", cp]);
    expect(signed.code).toBe(0);
    const verified = await cli(["log", "verify", "--db", db, "--key", pub, "--checkpoint", cp]);
    expect(verified.code, verified.out + verified.err).toBe(0);
    expect(verified.out).toContain("OK");
  });
});

describe("the other governed surfaces (card GV32b)", () => {
  it("engram mcp --http with credentials records a changed membership as engram serve does", async () => {
    const dir = await tempDir();
    const db = join(dir, "engram.db");
    const keys = join(dir, "keys.json");
    const key = (...actor: string[]) =>
      cli(["key", "create", "--keys", keys, ...actor, "--source", "model", "--expires", EXPIRES]);
    expect((await key("--as", "person:dana", "--member", "person:dana")).code).toBe(0);
    const argv = ["mcp", "--http", "0", "--keys", keys, "--db", db];
    const first = await startOnce(argv, "streamable HTTP on", 970_000);
    expect(first.code, first.out).toBe(0);
    expect(logEvents(db).filter((e) => e.op === "gate")).toEqual([]);
    expect((await key("--as", "person:eve", "--member", "team:core")).code).toBe(0);
    const second = await startOnce(argv, "streamable HTTP on", 980_000);
    expect(second.code, second.out).toBe(0);
    const gates = logEvents(db).filter((e) => e.op === "gate");
    expect(gates.map((e) => [e.policy_id, e.actor])).toEqual([
      ["engram/membership/change", "process:engram"],
    ]);
    expect(gates[0]?.reason).toContain("person:eve");
  });

  it("engram erase names the policy on every event of the offboarding", async () => {
    const dir = await tempDir();
    const db = join(dir, "engram.db");
    const root = join(dir, "store");
    mkdirSync(root);
    const store = ["--root", root, "--owner", "dana", "--db", db];
    const written = await cli(["write", "--content", "the release is on Monday", ...store]);
    expect(written.code, written.err).toBe(0);
    const erased = await cli(["erase", "--person", "person:dana", ...store]);
    expect(erased.code, erased.err).toBe(0);
    const events = logEvents(db);
    expect(events.map((e) => e.policy_id)).toContain("engram/offboard/erase");
    expect(new Set(events.map((e) => e.policy_sha256)).size).toBe(1);
    expect(events[0]?.policy_sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it("--audit-scope: a scope, this process's own, and carried into an installed entry", async () => {
    const bad = await cli(["mcp", "--as", "person:dana", "--audit-scope", "auditors"]);
    expect(bad.code).toBe(2);
    expect(bad.err).toMatch(/--audit-scope auditors is not a scope/);
    for (const command of [
      ["mcp", "--as", "person:dana"],
      ["policy", "history", "--as", "person:dana"],
    ]) {
      const served = await cli([
        ...command,
        ...["--audit-scope", "team:audit", "--server", "http://127.0.0.1:9"],
      ]);
      expect(served.code, command[0]).toBe(2);
      expect(served.err).toMatch(/over --server give it to engram serve/);
    }
    const dir = await tempDir();
    const installed = await cli(
      [
        ...["mcp", "install", "claude-code", "--no-skill", "--as", "person:dana"],
        ...["--audit-scope", "team:audit"],
      ],
      { cwd: dir, home: await tempDir(), env: { USERNAME: "Dana" } },
    );
    expect(installed.code, installed.err).toBe(0);
    const { args } = (
      JSON.parse(readFileSync(join(dir, ".mcp.json"), "utf8")) as {
        mcpServers: { engram: { args: string[] } };
      }
    ).mcpServers.engram;
    expect(args[args.indexOf("--audit-scope") + 1]).toBe("team:audit");
  });
});

describe("engram policy history from a server under --noninterference (card GV31's option)", () => {
  it("names a change by its event's id where the server answers no seq, and never prints an undefined one", () => {
    const answer = (seqs: boolean) =>
      ({
        auditor: true,
        audit_scope: "role:audit",
        policy: { sha256: "a".repeat(64), ...(seqs ? { seq: 4 } : {}) },
        changes: [
          {
            ...(seqs ? { seq: 4 } : {}),
            id: testId(980_001),
            ts: NOW,
            recorded_by: "process:engram",
            policy_sha256: "a".repeat(64),
            change: {
              kind: "policy",
              from: "b".repeat(64),
              to: "a".repeat(64),
              policy_id: "p",
              policy_version: 2,
            },
          },
        ],
        notes: [],
      }) as unknown as PolicyHistory;
    const plain = policyHistoryLines(answer(true), "person:ida").join("\n");
    expect(plain).toContain("recorded at seq 4");
    expect(plain).toContain("seq 4 at ");
    const shaped = policyHistoryLines(answer(false), "person:ida").join("\n");
    expect(shaped).toContain(`event ${testId(980_001)} at `);
    expect(shaped).not.toContain("seq");
    expect(shaped).not.toContain("undefined");
  });
});

/** The log's governance heads as stored. */
function heads(db: string) {
  const log = openSqlite(db);
  try {
    return log.prepare("SELECT * FROM governance_heads ORDER BY kind, subject").all();
  } finally {
    log.close();
  }
}

// The review of card GV32b: `engram policy history` under a policy other than
// the one the log was served under recorded a policy change in the auditor's
// name and moved the head it then reported.
describe("a command that writes nothing records no policy change (card GV32b's review)", () => {
  /** A log governed under medium, holding one item of dana's and one read. */
  async function governedLog() {
    const dir = await tempDir();
    const db = join(dir, "engram.db");
    const root = join(dir, "store");
    mkdirSync(root);
    const store = ["--root", root, "--owner", "dana", "--db", db];
    const written = await cli([
      ...["write", "--facet", "expertise", "--key", "tools", "--content", "the release script"],
      ...store,
    ]);
    expect(written.code, written.err).toBe(0);
    const read = await cli(["read", "release", ...store]);
    expect(read.code, read.err).toBe(0);
    const events = logEvents(db);
    const item = events.find((e) => e.op === "write")?.item_id as string;
    const readId = events.find((e) => e.op === "read")?.id as string;
    return { db, root, item, readId };
  }

  it("policy history and events under another --policy leave the log and its head as they are, and history says which policy the log last recorded", async () => {
    const { db } = await governedLog();
    const events = logEvents(db);
    const before = heads(db);
    const recorded = String(before[0]?.digest);
    const strict = ["--db", db, "--policy", "strict"];
    const listed = await cli(["events", ...strict, "--owner", "dana"]);
    expect(listed.code, listed.err).toBe(0);
    const auditor = ["--as", "person:ida", "--member", "role:audit"];
    const history = await cli(["policy", "history", ...strict, ...auditor]);
    expect(history.code, history.err).toBe(0);
    expect(logEvents(db)).toEqual(events);
    expect(heads(db)).toEqual(before);
    expect(history.out).toContain(`last recorded policy: sha256 ${recorded}`);
    expect(history.out).not.toContain("policy in force");
    // The reader's own policy is another: a note gives both.
    const note = history.out.split("\n").find((l) => l.includes("last recorded (sha256"));
    expect(note).toContain(recorded);
    expect(note?.match(/[0-9a-f]{64}/g)).toHaveLength(2);
    // Under the recorded policy there is no such note.
    const same = await cli(["policy", "history", "--db", db, "--policy", "medium", ...auditor]);
    expect(same.out).not.toContain("last recorded (sha256");
    // The next command that appends records the change, once, before its own event.
    const read = await cli([
      "read",
      ...strict,
      "--owner",
      "dana",
      "--root",
      join(dirname(db), "store"),
    ]);
    expect(read.code, read.err).toBe(0);
    const added = logEvents(db).slice(events.length);
    expect(added[0]).toMatchObject({ policy_id: "engram/policy/change", actor: "person:dana" });
    expect(added.filter((e) => e.policy_id === "engram/policy/change")).toHaveLength(1);
    expect(added.at(-1)?.op).toBe("read");
    expect(new Set(added.map((e) => e.policy_sha256))).toEqual(
      new Set([String(heads(db)[0]?.digest)]),
    );
  });

  it("a log no governed workspace opened says so, and stays so", async () => {
    const { db } = await governedLog();
    const bare = openSqlite(db);
    bare.prepare("DELETE FROM governance_heads").run();
    bare.close();
    const history = await cli([
      ...["policy", "history", "--db", db, "--as", "person:ida", "--member", "role:audit"],
    ]);
    expect(history.code, history.err).toBe(0);
    expect(history.out).toContain("last recorded policy: none");
    expect(heads(db)).toEqual([]);
  });

  // Every plane command, with the values its form would give, whose registry
  // entry answers "none"; run under a policy the log did not last record.
  type Case = [
    name: string,
    values: Values,
    argv: (w: { item: string; readId: string }) => string[],
  ];
  const CASES: Case[] = [
    ["check", {}, (w) => ["check", "--id", w.item, "--content", "a note"]],
    ["supersede", {}, (w) => ["supersede", w.item]],
    [
      "grants --facet",
      {},
      () => [
        "grants",
        "--facet",
        "expertise",
        "--add",
        "person:sam,mode=read,expires=2026-12-01T00:00:00Z",
      ],
    ],
    ["review list", {}, () => ["review", "list"]],
    ["review approve", { batch: "b" }, () => ["review", "approve", "--batch", "b"]],
    ["review reject", { batch: "b" }, () => ["review", "reject", "--batch", "b", "--note", "no"]],
    ["review approve", { source: "model" }, () => ["review", "approve", "--source", "model"]],
    ["review approve", { facet: "expertise" }, () => ["review", "approve", "--facet", "expertise"]],
    ["review approve", { kind: "model" }, () => ["review", "approve", "--kind", "model"]],
    [
      "review reject",
      { source: "model" },
      () => ["review", "reject", "--source", "model", "--note", "no"],
    ],
    [
      "review reject",
      { facet: "expertise" },
      () => ["review", "reject", "--facet", "expertise", "--note", "no"],
    ],
    [
      "review reject",
      { kind: "model" },
      () => ["review", "reject", "--kind", "model", "--note", "no"],
    ],
    ["explain", {}, (w) => ["explain", w.readId]],
    ["explain --absent", {}, (w) => ["explain", "--absent", w.item, "nothing"]],
    ["events", {}, () => ["events"]],
    ["consent list", {}, () => ["consent", "list"]],
    ["withhold list", {}, () => ["withhold", "list"]],
    ["notices list", {}, () => ["notices", "list"]],
    ["policy history", {}, () => ["policy", "history"]],
    ["who-can-read", {}, (w) => ["who-can-read", w.item]],
    ["twin confirm", { check: true }, (w) => ["twin", "confirm", w.item, "--check"]],
    ["twin disclosures", {}, () => ["twin", "disclosures"]],
    ["twin answer", {}, (w) => ["twin", "answer", w.readId, "the", "release"]],
    [
      "twin answer",
      { reply: "x", check: true },
      (w) => ["twin", "answer", w.readId, "--reply", "x", "--model", "probe/model", "--check"],
    ],
    ["twin interview", { "dry-run": true }, () => ["twin", "interview", "--dry-run"]],
    ["twin asks", {}, () => ["twin", "asks"]],
    ["twin hold list", {}, () => ["twin", "hold", "list"]],
    ["twin held list", {}, () => ["twin", "held", "list"]],
    ["twin delivered", {}, () => ["twin", "delivered"]],
  ];
  /** The entries answering "none" that open no plane workspace of their own. */
  const NOT_PLANE = [
    "guard stats",
    "simulate",
    "doctor",
    "log verify",
    "audit export",
    "audit verify",
    "audit ropa",
    "verify-receipt",
  ];

  it("holds for every plane command whose registry entry answers none, and the list is whole", async () => {
    const w = await governedLog();
    const events = logEvents(w.db);
    const before = heads(w.db);
    for (const [name, values, argv] of CASES) {
      const spec = REGISTRY.find((s) => s.name === name);
      expect(spec?.writes(values, {}), name).toBe("none");
      const takes = spec?.parse ?? spec?.options ?? {};
      const args = [
        ...argv(w),
        ...["--db", w.db, "--policy", "strict", "--owner", "dana"],
        // The store too, where the command takes one: a store named is still not adopted.
        ...(Object.hasOwn(takes, "root") && name !== "explain" ? ["--root", w.root] : []),
      ];
      const r = await cli(args);
      expect(r.code, `${name}: ${r.err}`).not.toBe(2);
      expect(r.err, name).not.toContain("no such");
      expect(logEvents(w.db).length, `${name} appended`).toBe(events.length);
      expect(heads(w.db), `${name} moved a head`).toEqual(before);
    }
    const listed = new Set([...CASES.map(([name]) => name), ...NOT_PLANE]);
    const none = REGISTRY.filter(
      (s) => Object.hasOwn(s.options, "db") && s.writes({}, {}) === "none",
    ).map((s) => s.name);
    expect(none.filter((n) => !listed.has(n))).toEqual([]);
    // A command that writes nothing only under one of its flags (twin confirm --check) needs a
    // case that gives that flag: the case above without it would not run the form that writes nothing.
    const flagged = REGISTRY.flatMap((s) =>
      Object.hasOwn(s.options, "db") && s.writes({}, {}) !== "none"
        ? Object.entries(s.options)
            .filter(([k, o]) => s.writes({ [k]: o.type === "boolean" ? true : "x" }, {}) === "none")
            .map(([k]) => ({ name: s.name, flag: k }))
        : [],
    );
    // mcp install --print opens no log at all: it prints a harness's entry.
    const given = (name: string, flag: string) =>
      (name === "mcp install" && flag === "print") ||
      CASES.some(([n, values]) => n === name && Object.hasOwn(values, flag));
    expect(flagged.filter(({ name, flag }) => !given(name, flag))).toEqual([]);
  });
});
