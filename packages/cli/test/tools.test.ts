// Card E8.20, Phase A: the CLI's operations as MCP tool handlers, before
// they are wired into the server (Phase B). Each runs on a temporary home,
// project and log, in process through the client `engram mcp` would hold:
// the arguments checked against each tool's schema; the path rule (inside
// the project, the workspace's .engram folder, the key folder, or a folder
// --allow-path names; a link leading out refused); every secret written to
// an owner-only file and never in an answer; the governance and operator acts
// refused under --authority model, or denied there by the plane; the
// irreversible acts' plans; and each tool's happy path, end to end where the
// CLI's own verifiers can check it (a checkpoint, an audit report and an
// erasure receipt each verify). Card TW62: the key, import and ingest tools
// also have a plan, answered only with as_person (the person's act); the key
// tool refuses an import key without it as invalid arguments whose next line
// names as_person.

import { execFileSync } from "node:child_process";
import {
  existsSync,
  linkSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { userInfo } from "node:os";
import { basename, dirname, join } from "node:path";
import { Readable } from "node:stream";
import { loadPreset, openSqlite } from "@engram/core";
import { DISCLOSURES } from "@engram/server";
import { afterEach, describe, expect, it } from "vitest";
import { connect } from "../src/connect.ts";
import { durabilityWords } from "../src/doctor.ts";
import { cutWriter } from "../src/log.ts";
import type { Io } from "../src/run.ts";
import { checkedPath, claimNew } from "../src/tools/context.ts";
import {
  CLI_TOOLS,
  type CliTool,
  checkArgs,
  planTool,
  runTool,
  type ToolAnswer,
  type ToolContext,
} from "../src/tools/index.ts";
import { keepSecret, makeFolders, serversDurability, unmake } from "../src/tools/local.ts";
import { cli, logEvents, NOW, tempDir } from "./helpers.ts";

const SECRET = "Dana's locker code is 4417";
const DANA = { id: "person:dana", level: "person" as const, memberships: ["person:dana"] };
const PROBES: Io["doctorProbes"] = {
  "adapter mem0": async () => ["ok", "a fixture probe"],
  "adapter letta": async () => ["ok", "a fixture probe"],
};
const tool = (name: string) => CLI_TOOLS.find((t) => t.name === name) as CliTool;

/** A tool's plan, which this call must have. */
async function planOf(...a: Parameters<typeof planTool>) {
  const plan = await planTool(...a);
  if (plan === undefined) throw new Error(`${a[0].name} planned nothing`);
  return plan;
}

/** Every answer the suite saw, scanned for secrets at the end. */
const answers: { tool: string; answer: ToolAnswer }[] = [];
/** The secrets the suite made, which no answer may carry. */
const secrets: string[] = [];

let ids = 0;
/** The connections a test opened, closed after it so its log's files can be removed. */
const open: { close(): void }[] = [];
afterEach(() => {
  for (const c of open.splice(0)) c.close();
});

interface Launch {
  authority?: "delegated" | "model";
  policy?: string;
  env?: Record<string, string>;
  seed?: boolean;
  /** Also a team note the erasure leaves: verify-receipt's positive control for the store. */
  team?: boolean;
  allowPaths?: string[];
  server?: string;
  /** The log's path, given the home (default <home>/.engram/engram.db). */
  db?: (home: string) => string;
  /** Card GV6: `engram mcp --durability`, carried on the launch as mcp.ts carries it. */
  durability?: "full" | "normal";
}

/**
 * A launch of `engram mcp` as the tools see it: a temporary home whose
 * .engram folder holds the log, a temporary project holding the files store,
 * dana's memories seeded through the CLI, and the in-process client.
 */
async function launched(o: Launch = {}) {
  const home = await tempDir();
  const project = await tempDir();
  const db = o.db?.(home) ?? join(home, ".engram", "engram.db");
  const root = join(project, "mem");
  mkdirSync(join(home, ".engram"), { recursive: true });
  mkdirSync(root);
  const env = o.env ?? {};
  const policy = o.policy === undefined ? [] : ["--policy", o.policy];
  if (o.seed !== false)
    for (const content of [SECRET, "Dana prefers the blue runbook."]) {
      const w = await cli(
        ["write", "--root", root, "--owner", "dana", "--db", db, ...policy, "--content", content],
        { home, cwd: project, env },
      );
      expect(w.code, w.err).toBe(0);
    }
  if (o.team === true) {
    const t = await cli(
      [
        "write",
        "--root",
        root,
        "--owner",
        "dana",
        "--db",
        db,
        "--scope",
        "team:core",
        "--member",
        "person:dana",
        "--member",
        "team:core",
        "--content",
        "The team deploys on Tuesdays.",
      ],
      { home, cwd: project, env },
    );
    expect(t.code, t.err).toBe(0);
  }
  const io: Io = {
    out: () => undefined,
    err: () => undefined,
    cwd: project,
    home,
    now: () => NOW,
    newId: () => `01940000-0000-7000-8000-${String(++ids).padStart(12, "0")}`,
    env,
    nodeVersion: process.versions.node,
    repo: undefined,
    doctorProbes: PROBES,
  };
  const flags = {
    db,
    root,
    owner: "dana",
    ...(o.policy === undefined ? {} : { policy: o.policy }),
    ...(o.durability === undefined ? {} : { durability: o.durability }),
  };
  const conn = connect(
    io,
    flags,
    () => ({ ...flags, requireStore: false }),
    (ws) => ws.open(),
  );
  open.push(conn);
  const ctx: ToolContext = {
    io,
    launch: o.server === undefined ? flags : { server: o.server },
    client: conn.client,
    authorityClient: conn.client,
    asAuthority: (fn) => fn(),
    content: { ...DANA, source: "model" },
    authority: o.authority === "model" ? undefined : { ...DANA, source: "user" },
    allowPaths: o.allowPaths ?? [],
  };
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const answer = await runTool(tool(name), args, ctx);
    answers.push({ tool: name, answer });
    return answer;
  };
  const files = () => readdirSync(root).filter((f) => f.endsWith(".md"));
  return { home, project, db, root, ctx, conn, call, files };
}

describe("the arguments", () => {
  it("are checked against each tool's schema: unknown, missing, mistyped and out of the enum", () => {
    const create = tool("engram_key_create").inputSchema;
    expect(() => checkArgs(create, { source: "model", nope: 1 })).toThrow(/unknown argument nope/);
    expect(() => checkArgs(create, {})).toThrow(/give source/);
    expect(() => checkArgs(create, { source: 3 })).toThrow(/source must be a non-empty string/);
    expect(() => checkArgs(create, { source: "operator" })).toThrow(/one of model, user, import/);
    const erase = tool("memory_erase").inputSchema;
    expect(() =>
      checkArgs(erase, { person: "person:dana", handover: [{ scope: "role:x" }] }),
    ).toThrow(/scope and successor/);
    expect(checkArgs(erase, { person: "person:dana" })).toEqual({ person: "person:dana" });
  });

  /** The tools whose plan is a person act's (card TW62): made only with as_person. */
  const PERSON_ACT_TOOLS = ["engram_key_create", "memory_import", "memory_ingest"];

  it("every tool has a distinct name, a closed-world annotation and a description an agent can read", () => {
    const names = CLI_TOOLS.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    for (const t of CLI_TOOLS) {
      expect(t.name).toMatch(/^(engram|memory)_[a-z_]+$/);
      expect(t.annotations.openWorldHint).toBe(false);
      expect(t.description.length).toBeGreaterThan(60);
      expect(t.description).not.toMatch(/[–—]/);
      // An irreversible act has a plan for its confirm token, and is marked
      // destructive; a person act (card TW62) has one too, answered only with
      // as_person, and adds rather than destroys.
      if (t.plan === undefined) continue;
      if (PERSON_ACT_TOOLS.includes(t.name)) {
        expect(t.annotations.destructiveHint, t.name).toBe(false);
        expect(
          (t.inputSchema.properties as Record<string, { type?: string }>).as_person?.type,
          t.name,
        ).toBe("boolean");
      } else expect(t.annotations.destructiveHint, t.name).toBe(true);
    }
    expect(
      CLI_TOOLS.filter((t) => t.plan !== undefined)
        .map((t) => t.name)
        .sort(),
    ).toEqual(
      [
        "engram_install",
        "engram_key_revoke",
        "engram_operator_key_rotate",
        "memory_erase",
        ...PERSON_ACT_TOOLS,
      ].sort(),
    );
  });
});

describe("the path rule", () => {
  it("refuses a path outside the project, the workspace's .engram folder and the key folder", async () => {
    const { call } = await launched({ seed: false });
    const elsewhere = join(await tempDir(), "engram.db");
    const r = await call("engram_log_verify", { db: elsewhere });
    expect(r.ok).toBe(false);
    expect(r.text).toMatch(/lies outside the project/);
    expect(r.text).toMatch(/--allow-path/);
  });

  it("admits a folder the launch named with --allow-path", async () => {
    const outside = await tempDir();
    const { call } = await launched({ allowPaths: [outside] });
    const r = await call("memory_export_subject", { out: join(outside, "bundle.jsonl") });
    expect(r.ok, r.text).toBe(true);
    expect(existsSync(join(outside, "bundle.jsonl"))).toBe(true);
  });

  it("judges a link inside the project where it leads", async () => {
    const outside = await tempDir();
    const { call, project } = await launched({ seed: false });
    symlinkSync(outside, join(project, "escape"), "junction");
    const r = await call("engram_signing_key_create", { out: join(project, "escape", "k.pem") });
    expect(r.ok).toBe(false);
    expect(r.text).toMatch(/lies outside the project/);
    expect(existsSync(join(outside, "k.pem"))).toBe(false);
  });

  it("over --server a tool that reads the log needs a log file named", async () => {
    const { call } = await launched({ seed: false, server: "http://127.0.0.1:7313" });
    const r = await call("engram_log_verify");
    expect(r.ok).toBe(false);
    expect(r.text).toMatch(/the log is the server's at http:\/\/127.0.0.1:7313/);
  });
});

describe("API keys", () => {
  it("a created key goes to an owner-only file; the answer has its path, id and masked form only", async () => {
    const { call, home } = await launched({ seed: false });
    const r = await call("engram_key_create", { source: "model" });
    expect(r.ok, r.text).toBe(true);
    const s = r.structured as { id: string; key: string; secret_file: string; keys_file: string };
    expect(s.secret_file).toBe(join(home, ".engram", "secrets", `${s.id}.key`));
    const secret = readFileSync(s.secret_file, "utf8").trim();
    secrets.push(secret);
    expect(secret).toMatch(/^egk_[0-9a-f]{12}_/);
    expect(s.key).toBe(`egk_${s.id}_****${secret.slice(-4)}`);
    if (process.platform !== "win32") expect(statSync(s.secret_file).mode & 0o777).toBe(0o600);
    expect(JSON.stringify(r)).not.toContain(secret);
    const held = readFileSync(s.keys_file, "utf8");
    expect(held).not.toContain(secret);
    expect(r.structured.actor).toEqual({ ...DANA, source: "model" });
    // A key that never outranks the session names no plan (card TW62).
    expect(r.structured).toEqual({
      id: s.id,
      key: s.key,
      secret_file: s.secret_file,
      keys_file: s.keys_file,
      actor: { ...DANA, source: "model" },
      delegate: false,
      content_recorded_as: "model",
      expires: "2026-11-24T12:00:00.000Z",
    });
    // The import actor's key, model-sourced: card TW38 refuses an import-sourced one.
    const imp = await call("engram_key_create", { source: "model", for: "import" });
    expect(imp.structured.actor).toEqual({ ...DANA, id: "import:person:dana", source: "model" });
    expect(imp.structured).toMatchObject({ delegate: false, content_recorded_as: "model" });
    expect(imp.structured).not.toHaveProperty("plan");
    secrets.push(readFileSync(imp.structured.secret_file as string, "utf8").trim());
    // An import key without as_person (card TW62): refused as invalid arguments, the next line naming as_person.
    const above = await call("engram_key_create", { source: "import", for: "import" });
    expect(above).toMatchObject({ ok: false, outcome: "invalid" });
    expect(above.text).toBe(
      "an import-sourced key would record what it writes as imported, above this session's own content (model): set as_person to make it as your person's act, on a plan, a notice to them until seen",
    );
    expect(above.next).toBe(
      "call engram_key_create again with as_person true, when your person asks for such a key",
    );
    // A model key is never the person's act.
    const modelAsPerson = await call("engram_key_create", { source: "model", as_person: true });
    expect(modelAsPerson).toMatchObject({ ok: false });
    expect(modelAsPerson.text).toMatch(/a model key never outranks this session/);
    expect((await call("engram_key_list")).structured.keys).toHaveLength(2);
  });

  it("never writes a key over a file, and makes no key when its file is taken", async () => {
    const { call, home } = await launched({ seed: false });
    const taken = join(home, ".engram", "secrets", "taken.key");
    mkdirSync(dirname(taken), { recursive: true });
    writeFileSync(taken, "x");
    const r = await call("engram_key_create", { source: "model", secret_out: taken });
    expect(r.ok).toBe(false);
    expect(r.text).toMatch(/exists: a tool never writes over a file/);
    expect(readFileSync(taken, "utf8")).toBe("x");
    const list = await call("engram_key_list");
    expect(list.structured.keys).toEqual([]);
  });

  it("E8.20-6: a key whose file cannot be made after it exists is revoked, and named", async () => {
    const { call, home } = await launched({ seed: false });
    // A file where the secret's folder would be: the key is made, then its file is not.
    const blocker = join(home, ".engram-keys", "afile");
    mkdirSync(dirname(blocker), { recursive: true });
    writeFileSync(blocker, "x");
    const r = await call("engram_key_create", {
      source: "model",
      secret_out: join(blocker, "x.key"),
    });
    expect(r.ok).toBe(false);
    expect(r.outcome).toBe("failure");
    const list = await call("engram_key_list");
    const keys = list.structured.keys as { id: string; status: string }[];
    expect(keys.map((k) => k.status)).toEqual(["revoked"]);
    expect(r.text).toContain(`key ${keys[0]?.id} was revoked, so no usable key is left`);
  });

  it("E8.20-6: when the revoke fails too, both errors are said and the key is named as maybe active", () => {
    const made = { key: "egk_0123456789ab_secretpart", id: "0123456789ab" };
    const failing = {
      write: () => {
        throw new Error("the disk is full");
      },
      revoke: () => {
        throw new Error("the key file is locked");
      },
    };
    expect(() => keepSecret(made, "/x/y.key", "/x/keys.json", failing)).toThrow(
      /the disk is full.*revoking the key failed too \(the key file is locked\): key 0123456789ab in \/x\/keys.json may still be active/,
    );
    let revoked = "";
    expect(() =>
      keepSecret(made, "/x/y.key", "/x/keys.json", {
        write: failing.write,
        revoke: (id) => {
          revoked = id;
        },
      }),
    ).toThrow(/key 0123456789ab was revoked/);
    expect(revoked).toBe("0123456789ab");
  });

  it("lists masked keys, and revokes only this principal's own after its plan", async () => {
    const { call, ctx } = await launched({ seed: false });
    const mine = await call("engram_key_create", { source: "user" });
    secrets.push(readFileSync(mine.structured.secret_file as string, "utf8").trim());
    // Eve's key, made at the terminal: never this session's to revoke.
    const keys = mine.structured.keys_file as string;
    const eve = await cli(
      [
        "key",
        "create",
        "--keys",
        keys,
        "--as",
        "person:eve",
        "--source",
        "user",
        "--expires",
        "2027-01-01T00:00:00.000Z",
        "--json",
      ],
      { home: ctx.io.home },
    );
    const eveKey = JSON.parse(eve.out) as { id: string; key: string };
    secrets.push(eveKey.key);
    const list = await call("engram_key_list");
    expect((list.structured.keys as unknown[]).length).toBe(2);
    expect(JSON.stringify(list)).not.toContain(eveKey.key);
    await expect(planOf(tool("engram_key_revoke"), { id: eveKey.id }, ctx)).rejects.toThrow(
      /person:eve's; this session revokes only its own/,
    );
    const plan = await planOf(tool("engram_key_revoke"), { id: mine.structured.id }, ctx);
    expect(plan.steps.join("\n")).toMatch(/cannot be undone/);
    expect(plan.resolved).toEqual({ id: mine.structured.id, keys });
    const revoked = await call("engram_key_revoke", { id: mine.structured.id as string });
    expect(revoked.ok, revoked.text).toBe(true);
    const after = await call("engram_key_list");
    const statuses = (after.structured.keys as { id: string; status: string }[]).map((k) => [
      k.id,
      k.status,
    ]);
    expect(statuses).toContainEqual([mine.structured.id, "revoked"]);
    expect(statuses).toContainEqual([eveKey.id, "active"]);
  });
});

describe("the operator key and the signing key", () => {
  it("an operator key file is made in the key folder; its id and path are answered, never the key", async () => {
    const { call, home } = await launched({ seed: false });
    const r = await call("engram_operator_key_create");
    expect(r.ok, r.text).toBe(true);
    const path = r.structured.path as string;
    expect(path.startsWith(join(home, ".engram-keys"))).toBe(true);
    const key = (JSON.parse(readFileSync(path, "utf8")) as { key: string }).key;
    secrets.push(key);
    expect(JSON.stringify(r)).not.toContain(key);
  });

  it("rotates a sealed log's keys after its plan, recorded as the authority actor's event", async () => {
    const home = await tempDir();
    const old = join(home, ".engram-keys", "old.key");
    const made = await cli(["operator-key", "create", "--out", old], { home });
    expect(made.code, made.err).toBe(0);
    const policy = join(await tempDir(), "shred.json");
    writeFileSync(policy, JSON.stringify({ ...loadPreset("medium"), erasure: { mode: "shred" } }));
    const { call, ctx } = await launched({
      policy,
      env: { ENGRAM_OPERATOR_KEY: old },
      allowPaths: [join(home, ".engram-keys")],
    });
    secrets.push((JSON.parse(readFileSync(old, "utf8")) as { key: string }).key);
    const plan = await planOf(tool("engram_operator_key_rotate"), {}, ctx);
    expect(plan.steps[0]).toMatch(/rewrap every data key and digest key/);
    const r = await call("engram_operator_key_rotate");
    expect(r.ok, r.text).toBe(true);
    expect(r.structured).toMatchObject({
      verdict: "rotated",
      data_keys: [{ scope: "person:dana", version: 1 }],
    });
    expect(r.structured.digest_keys).toHaveLength(1);
    expect(r.structured.from).toBe(plan.resolved.from);
    const next = (
      JSON.parse(readFileSync(r.structured.key_file as string, "utf8")) as { key: string }
    ).key;
    secrets.push(next);
  });

  it("a signing key's private half goes to an owner-only file; the public key is answered", async () => {
    const { call } = await launched({ seed: false });
    const r = await call("engram_signing_key_create");
    expect(r.ok, r.text).toBe(true);
    const priv = readFileSync(r.structured.private_key_file as string, "utf8");
    secrets.push(priv.split("\n")[1] as string);
    expect(priv).toMatch(/PRIVATE KEY/);
    expect(JSON.stringify(r)).not.toMatch(/PRIVATE KEY/);
    expect(r.structured.public_key).toMatch(/^MCowBQYDK2Vw/);
  });
});

describe("the log, the audit report and the erasure receipt", () => {
  it("a checkpoint signed and kept outside the log makes log verify OK", async () => {
    const { call, project } = await launched();
    const key = await call("engram_signing_key_create");
    const out = join(project, "checkpoint.json");
    const cp = await call("engram_log_checkpoint", {
      key: key.structured.private_key_file as string,
      out,
    });
    expect(cp.ok, cp.text).toBe(true);
    const unsigned = await call("engram_log_verify");
    expect(unsigned.structured.verdict).toBe("UNSIGNED");
    const ok = await call("engram_log_verify", {
      key: key.structured.public_key_file as string,
      checkpoint: [out],
    });
    expect(ok.structured.verdict).toBe("OK");
  });

  it("engram_log_rebuild loads the snapshot a rollup saved and replays the reads after it; full replays every event (card GV19)", async () => {
    const { call, project, home, db, root } = await launched();
    const read = () =>
      cli(["read", "--root", root, "--owner", "dana", "--db", db], { home, cwd: project });
    expect((await read()).code).toBe(0);
    const key = await call("engram_signing_key_create");
    const priv = key.structured.private_key_file as string;
    const r = await call("engram_log_rollup", { key: priv });
    expect(r.ok, r.text).toBe(true);
    expect(r.structured.snapshot).toMatchObject({ n: 1 });
    expect((await read()).code).toBe(0);
    const rebuilt = await call("engram_log_rebuild");
    expect(rebuilt.ok, rebuilt.text).toBe(true);
    expect(rebuilt.structured).toMatchObject({
      verdict: "rebuilt",
      from: "snapshot",
      snapshot: { n: 1, cut: "rollup", cut_n: 1 },
      refused: [],
      walked: true,
    });
    expect(rebuilt.structured.replayed as number).toBeGreaterThan(0);
    const full = await call("engram_log_rebuild", { full: true });
    expect(full.structured).toMatchObject({ verdict: "rebuilt", from: "events", snapshot: null });
    const checked = await call("engram_log_verify", { projection: true });
    expect(checked.structured.verdict, checked.text).toBe("OK");
  });

  it("a rollup moves the reads to a new folder's file, which log verify checks; a seal is refused under redaction (card GV18)", async () => {
    const { call, project, home, db, root } = await launched();
    const read = await cli(["read", "--root", root, "--owner", "dana", "--db", db], {
      home,
      cwd: project,
    });
    expect(read.code, read.err).toBe(0);
    const key = await call("engram_signing_key_create");
    const priv = key.structured.private_key_file as string;
    // A cut's file holds every actor's read events and explanation rows (a
    // segment, the chain's bodies), so a tool writes it only under cuts/ in
    // the workspace's .engram folder, where the hook keeps an agent out
    // (GV18's fifth review): a folder in the project is refused, nothing made.
    for (const name of ["engram_log_rollup", "engram_log_seal"]) {
      const outside = await call(name, { key: priv, out: join(project, "dump") });
      expect(outside.ok, name).toBe(false);
      expect(outside.text).toContain("lies outside the cuts folder");
      expect(existsSync(join(project, "dump"))).toBe(false);
    }
    const cuts = join(home, ".engram", "cuts");
    // The folder must be new: a tool never writes beside a file it did not make.
    mkdirSync(join(cuts, "taken"), { recursive: true });
    const taken = await call("engram_log_rollup", { key: priv, out: join(cuts, "taken") });
    expect(taken.ok).toBe(false);
    const r = await call("engram_log_rollup", { key: priv, out: join(cuts, "mine") });
    expect(r.ok, r.text).toBe(true);
    expect(dirname(r.structured.path as string)).toBe(join(realpathSync.native(cuts), "mine"));
    expect(r.structured).toMatchObject({ verdict: "rolled up", kind: "rollup", n: 1 });
    const file = r.structured.path as string;
    expect(readFileSync(file).subarray(0, 4).toString("hex")).toBe("28b52ffd");
    // Two default folders in the same second do not clash (GV18's review).
    const first = await call("engram_log_rollup", { key: priv });
    const second = await call("engram_log_rollup", { key: priv });
    expect(first.ok, first.text).toBe(true);
    expect(second.ok, second.text).toBe(true);
    expect(second.structured.folder).not.toBe(first.structured.folder);
    const v = await call("engram_log_verify", {
      key: key.structured.public_key_file as string,
      segment: [file],
    });
    expect(v.structured.verdict, v.text).toBe("UNSIGNED");
    expect(v.structured.segments).toMatchObject({ ok: true });
    // The hook keeps the agent's own file and shell tools out of the file the
    // tool answered, in Claude Code and in Codex (GV18's fifth review).
    const codex = (tool_name: string, tool_input: Record<string, unknown>) => ({
      session_id: "s",
      turn_id: "t",
      transcript_path: null,
      cwd: project,
      hook_event_name: "PreToolUse",
      model: "gpt-5.5-codex",
      permission_mode: "default",
      tool_name,
      tool_input,
      tool_use_id: "call_1",
    });
    const hook = (harness: string, input: unknown) =>
      cli(["hook", harness, "--db", db], {
        home,
        cwd: project,
        env: { CODEX_HOME: join(home, ".codex") },
        stdin: Readable.from([JSON.stringify(input)]),
      });
    for (const [harness, input] of [
      ["claude-code", { tool_name: "Read", tool_input: { file_path: file }, cwd: project }],
      [
        "claude-code",
        { tool_name: "Bash", tool_input: { command: `zstd -dc ${file}` }, cwd: project },
      ],
      ["codex", codex("Bash", { command: `cat ${file}` })],
      ["codex", codex("Bash", { command: `cp ${file} ${join(project, "copy.zst")}` })],
    ] as const) {
      const h = await hook(harness, input);
      expect(h.code, h.err).toBe(0);
      const out = JSON.parse(h.out || "{}").hookSpecificOutput;
      expect(out?.permissionDecision, `${harness} ${JSON.stringify(input)}`).toBe("deny");
      // Denied for the path, not for input the hook could not read.
      expect(out?.permissionDecisionReason).not.toContain("not a PreToolUse");
    }
    // The control: the same input shapes on a file of the project go on.
    const free = join(project, "notes.txt");
    for (const [harness, input] of [
      ["claude-code", { tool_name: "Read", tool_input: { file_path: free }, cwd: project }],
      ["codex", codex("Bash", { command: `cat ${free}` })],
    ] as const)
      expect((await hook(harness, input)).out, harness).toBe("");
    // The hook's reason says what the path is (card GV52, card GV18's sixth
    // review, point 5): one of Engram's own files, not a store's root.
    const why = await hook("claude-code", {
      tool_name: "Read",
      tool_input: { file_path: file },
      cwd: project,
    });
    const reason = JSON.parse(why.out).hookSpecificOutput.permissionDecisionReason as string;
    expect(reason).not.toContain("root of store");
    const before = readdirSync(cuts).sort();
    const sealed = await call("engram_log_seal", { key: priv });
    expect(sealed.ok).toBe(false);
    expect(sealed.text).toContain("engram/log/seal/redaction");
    // A refused cut leaves no empty folder behind (card GV52, the sixth
    // review's point 4), nor does one refused with a folder named.
    expect(readdirSync(cuts).sort()).toEqual(before);
    const named = await call("engram_log_seal", { key: priv, out: join(cuts, "refused", "deep") });
    expect(named.ok).toBe(false);
    expect(existsSync(join(cuts, "refused"))).toBe(false);
  });

  // Card GV54, item 8: what a refused cut takes back is what it recorded as
  // made, however the folder it was given is named.
  it("a refused cut leaves every folder it did not make, under another letter case or by a link", async () => {
    const { call, home } = await launched();
    const key = await call("engram_signing_key_create");
    const priv = key.structured.private_key_file as string;
    const cuts = join(home, ".engram", "cuts");
    mkdirSync(join(cuts, "Kept", "Empty"), { recursive: true });
    mkdirSync(join(cuts, "real"));
    symlinkSync(join(cuts, "real"), join(cuts, "link"), "junction");
    const tree = () => readdirSync(cuts, { recursive: true }).map(String).sort();
    const before = tree();
    const named = [join("Kept", "Empty", "new", "deep"), join("link", "new"), join("real", "x")];
    if (process.platform === "win32" || process.platform === "darwin")
      named.push(join("KEPT", "empty", "new", "deep"), join("kept", "EMPTY", "n"));
    for (const out of named) {
      const r = await call("engram_log_seal", { key: priv, out: join(cuts, out) });
      expect(r.ok, out).toBe(false);
      expect(r.text, out).toContain("engram/log/seal/redaction");
      expect(tree(), out).toEqual(before);
    }
  });

  it("of two cuts given one folder at once, the one that did not make it fails before its commit when the other takes it back", async () => {
    const out = join(await tempDir(), "cuts", "one");
    const [first, second] = [makeFolders(out), makeFolders(out)];
    expect([first.length, second]).toEqual([2, []]);
    unmake(first);
    const writer = cutWriter(out);
    expect(() => writer.write("x-rollup-000001.json.zst", new Uint8Array([1]))).toThrow(/ENOENT/);
    writer.abort();
    expect(existsSync(out)).toBe(false);
    // Once a file is in it, it stays.
    const again = makeFolders(out);
    const late = cutWriter(out);
    late.write("x-rollup-000001.json.zst", new Uint8Array([1]));
    unmake(again);
    late.commit();
    expect(readdirSync(out)).toEqual(["x-rollup-000001.json.zst"]);
  });

  it("what a refused cut made is all it takes back, when a folder appears beside it or is renamed", async () => {
    const base = await tempDir();
    mkdirSync(join(base, "there", "empty"), { recursive: true });
    const made = makeFolders(join(base, "there", "empty", "a", "b"));
    expect(made).toEqual(["a", join("a", "b")].map((p) => join(base, "there", "empty", p)));
    unmake(made);
    expect(readdirSync(base, { recursive: true }).map(String).sort()).toEqual([
      "there",
      join("there", "empty"),
    ]);
    // Nothing was made: nothing goes, though every folder is empty.
    unmake(makeFolders(join(base, "there", "empty")));
    expect(existsSync(join(base, "there", "empty"))).toBe(true);
    // One that is a link by then is another's, and so is what it leads to.
    const again = makeFolders(join(base, "there", "empty", "c"));
    rmSync(again[0] as string, { recursive: true });
    mkdirSync(join(base, "target"));
    symlinkSync(join(base, "target"), again[0] as string, "junction");
    unmake(again);
    expect(existsSync(join(base, "target"))).toBe(true);
    expect(readdirSync(join(base, "there", "empty"))).toEqual(["c"]);
  });

  it("a rollup of a longer range answers every file it made, which log verify checks together (card GV68)", async () => {
    const { call, project, home, db, root } = await launched();
    for (let i = 0; i < 5; i++)
      expect(
        (await cli(["read", "--root", root, "--owner", "dana", "--db", db], { home, cwd: project }))
          .code,
      ).toBe(0);
    const key = await call("engram_signing_key_create");
    const r = await call("engram_log_rollup", {
      key: key.structured.private_key_file as string,
      entries: "2",
    });
    expect(r.ok, r.text).toBe(true);
    const paths = r.structured.paths as string[];
    expect(paths).toHaveLength(3);
    expect(r.text).toContain("in 3 files");
    expect(r.structured.path).toBe(paths[2]);
    expect(readdirSync(r.structured.folder as string).sort()).toEqual(
      paths.map((p) => basename(p)),
    );
    expect(r.structured.cuts).toMatchObject([{ n: 1 }, { n: 2 }, { n: 3 }]);
    const v = await call("engram_log_verify", {
      key: key.structured.public_key_file as string,
      segment: paths,
    });
    expect(v.structured.segments).toMatchObject({ ok: true });
    expect((v.structured.segments as { files: unknown[] }).files).toHaveLength(3);
    const bad = await call("engram_log_rollup", {
      key: key.structured.private_key_file as string,
      entries: "1",
    });
    expect(bad.ok).toBe(false);
    expect(bad.text).toContain("from 2 to 50000");
  });

  it("a rollup that fails at its third file answers the two it made, which verify, and the next call goes on (card GV68's review)", async () => {
    const { call, project, home, db, root } = await launched();
    for (let i = 0; i < 6; i++)
      expect(
        (await cli(["read", "--root", root, "--owner", "dana", "--db", db], { home, cwd: project }))
          .code,
      ).toBe(0);
    const key = await call("engram_signing_key_create");
    const args = { key: key.structured.private_key_file as string, entries: "2" };
    const log = openSqlite(db);
    try {
      log.exec(
        "CREATE TRIGGER third BEFORE INSERT ON rollups WHEN NEW.n = 3 BEGIN SELECT RAISE(ABORT, 'the third is stopped'); END",
      );
      const stopped = await call("engram_log_rollup", args);
      expect(stopped.ok).toBe(false);
      expect(stopped.text).toContain("the third is stopped");
      expect(stopped.text).toContain("stopped after 2 files");
      const paths = stopped.structured.paths as string[];
      expect(paths).toHaveLength(2);
      for (const p of paths) expect(stopped.text).toContain(basename(p));
      expect(stopped.structured.cuts).toMatchObject([{ n: 1 }, { n: 2 }]);
      // The two under their names, and nothing of the third.
      expect(readdirSync(stopped.structured.folder as string).sort()).toEqual(
        paths.map((p) => basename(p)),
      );
      log.exec("DROP TRIGGER third");
      const rest = await call("engram_log_rollup", args);
      expect(rest.ok, rest.text).toBe(true);
      expect((rest.structured.cuts as { n: number }[])[0]?.n).toBe(3);
      const v = await call("engram_log_verify", {
        key: key.structured.public_key_file as string,
        segment: [...paths, ...(rest.structured.paths as string[])],
      });
      expect(v.structured.segments, v.text).toMatchObject({ ok: true });
    } finally {
      log.close();
    }
  });

  // Card GV52 (card GV18's sixth review, point 1): a link or junction at
  // <.engram>/cuts would carry a cut's file wherever it points, outside the
  // place the hook guards; the tools refuse it and write nothing.
  it("a cuts folder that is a link or junction is refused, and nothing is written where it points", async () => {
    const { call, home, project } = await launched();
    const key = await call("engram_signing_key_create");
    const priv = key.structured.private_key_file as string;
    const elsewhere = join(project, "elsewhere");
    mkdirSync(elsewhere);
    mkdirSync(join(home, ".engram"), { recursive: true });
    symlinkSync(elsewhere, join(home, ".engram", "cuts"), "junction");
    for (const args of [{ key: priv }, { key: priv, out: join(home, ".engram", "cuts", "x") }]) {
      const r = await call("engram_log_rollup", args);
      expect(r.ok, JSON.stringify(args)).toBe(false);
      expect(r.text).toContain("is a link");
      expect(readdirSync(elsewhere)).toEqual([]);
    }
  });

  it("an audit report signed for this session verifies OK against the log", async () => {
    const { call } = await launched();
    const key = await call("engram_signing_key_create");
    const r = await call("engram_audit_export", {
      from: "2026-01-01T00:00:00.000Z",
      to: "2027-01-01T00:00:00.000Z",
      key: key.structured.private_key_file as string,
    });
    expect(r.ok, r.text).toBe(true);
    expect(r.structured.counted).toBe(2);
    const text = readFileSync(r.structured.path as string, "utf8");
    expect(r.structured.sha256).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(text).not.toContain("locker");
    const v = await call("engram_audit_verify", {
      report: r.structured.path as string,
      key: key.structured.public_key_file as string,
    });
    expect(v.structured.verdict, JSON.stringify(v.structured.checks)).toBe("OK");
  });

  it("the whole log's report, an operator's, verifies OK as whole_log; under --authority model it is refused", async () => {
    const { call } = await launched({ team: true });
    const key = await call("engram_signing_key_create");
    const window = { from: "2026-01-01T00:00:00.000Z", to: "2027-01-01T00:00:00.000Z" };
    const r = await call("engram_audit_export", {
      ...window,
      key: key.structured.private_key_file as string,
      viewer: "whole_log",
    });
    expect(r.ok, r.text).toBe(true);
    // Dana sees her two items' events; the whole log has the team note's too.
    expect(r.structured.counted).toBe(3);
    const v = await call("engram_audit_verify", {
      report: r.structured.path as string,
      key: key.structured.public_key_file as string,
      viewer: "whole_log",
    });
    expect(v.structured.verdict, JSON.stringify(v.structured.checks)).toBe("OK");
    const priv = key.structured.private_key_file as string;
    const model = await launched({ authority: "model", allowPaths: [dirname(priv)] });
    const refused = await model.call("engram_audit_export", {
      ...window,
      key: priv,
      viewer: "whole_log",
    });
    expect(refused.ok).toBe(false);
    expect(refused.text).toMatch(/--authority model/);
  });

  it("erases after its plan, with a signed receipt that verify-receipt finds valid", async () => {
    const { call, ctx, project, files } = await launched({ team: true });
    const key = await call("engram_signing_key_create");
    const args = {
      person: "person:dana",
      receipt: join(project, "receipt.json"),
      key: key.structured.private_key_file as string,
      reclaim: true,
    };
    const plan = await planOf(tool("memory_erase"), args, ctx);
    expect(plan.steps[0]).toMatch(/offboard person:dana as person:dana \(source user\)/);
    expect(plan.steps.join("\n")).toMatch(/cannot be undone/);
    expect(files()).toHaveLength(3);
    const r = await call("memory_erase", args);
    expect(r.ok, r.text).toBe(true);
    expect(r.structured).toMatchObject({
      decision: "allow",
      erased: 2,
      reclaimed: { truncated: true },
    });
    // The team note stays: verify-receipt's positive control for the store.
    expect(files()).toHaveLength(1);
    const v = await call("engram_verify_receipt", {
      receipt: args.receipt,
      key: [key.structured.public_key_file as string],
    });
    expect(v.structured.verdict, JSON.stringify(v.structured.checks)).toBe("valid");
  });

  it("under --authority model the plane denies an erasure: nothing erased", async () => {
    const { call, files } = await launched({ authority: "model" });
    const r = await call("memory_erase", { person: "person:dana" });
    expect(r.ok).toBe(false);
    expect(r.text).toMatch(/^memory_erase: denied: /);
    expect(files()).toHaveLength(2);
  });

  it("under --authority model an operator's act with no plane decision is refused, naming the flag", async () => {
    const { call } = await launched({ authority: "model", seed: false });
    for (const name of ["engram_key_create", "engram_operator_key_create", "engram_hook_install"]) {
      const args =
        name === "engram_key_create"
          ? { source: "model" }
          : name === "engram_hook_install"
            ? { harness: "claude-code" }
            : {};
      const r = await call(name, args);
      expect(r.ok, name).toBe(false);
      expect(r.text).toMatch(/--authority model/);
    }
  });
});

describe("the data tools", () => {
  it("the subject export writes the bundle to a new file and answers its sha256, counts and report", async () => {
    const { call } = await launched();
    const r = await call("memory_export_subject");
    expect(r.ok, r.text).toBe(true);
    const text = readFileSync(r.structured.path as string, "utf8");
    const { createHash } = await import("node:crypto");
    expect(r.structured.sha256).toBe(`sha256:${createHash("sha256").update(text).digest("hex")}`);
    expect(r.structured.items).toBe(2);
    expect(r.structured.report).toMatchObject({ subject: "person:dana" });
    // The bundle's content is in the file, not in the answer.
    expect(text).toContain("locker");
    expect(JSON.stringify(r)).not.toContain("locker");
    const again = await call("memory_export_subject", { out: r.structured.path as string });
    expect(again.ok).toBe(false);
  });

  it("imports a pasted Claude memory list as candidates written by import:<principal>", async () => {
    const { call, project } = await launched({ seed: false });
    writeFileSync(
      join(project, "claude.txt"),
      "- Dana's team ships on Thursdays\n- Dana uses the dark theme\n",
    );
    const r = await call("memory_import", { claude: "claude.txt" });
    expect(r.ok, r.text).toBe(true);
    expect(r.structured).toMatchObject({ actor: "import:person:dana", rows: 2, allowed: 2 });
    expect((r.structured.decisions as { status: string }[]).map((d) => d.status)).toEqual([
      "candidate",
      "candidate",
    ]);
  });

  it("imports the bundle the subject export wrote", async () => {
    const first = await launched();
    const exported = await first.call("memory_export_subject", { out: "bundle.jsonl" });
    const second = await launched({ seed: false });
    writeFileSync(
      join(second.project, "bundle.jsonl"),
      readFileSync(exported.structured.path as string),
    );
    const r = await second.call("memory_import", { file: "bundle.jsonl" });
    expect(r.ok, r.text).toBe(true);
    expect(r.structured).toMatchObject({ source: "bundle", rows: 2, allowed: 2 });
  });
});

describe("the machine tools", () => {
  it("doctor, discover and the record of processing answer with their JSON", async () => {
    const { call } = await launched();
    const doctor = await call("engram_doctor");
    expect(doctor.ok, doctor.text).toBe(true);
    expect(Array.isArray(doctor.structured.checks)).toBe(true);
    expect(doctor.structured).not.toHaveProperty("disclosure");
    // Card GV6: the durability mode the log commits under, stated.
    const durability = (doctor.structured.checks as { name: string; detail: string }[]).find(
      (c) => c.name === "durability",
    );
    expect(durability?.detail ?? "").toMatch(/^(full|in memory)|^no log yet/);
    // Card GV21: the log's writer lease, its epoch and the backend, stated.
    const lease = (doctor.structured.checks as { name: string; detail: string }[]).find(
      (c) => c.name === "writer lease",
    );
    expect(lease?.detail ?? "").toMatch(
      /^SQLite \d+\.\d+\.\d+; epoch 0: no server has served this log|^no log yet/,
    );
    // Card GV6's review: the session's own mode, not the backend's default, over stdio or --http;
    // over --server the server's mode is the server's to state.
    const normal = await (await launched({ durability: "normal" })).call("engram_doctor");
    const normalCheck = (
      normal.structured.checks as { name: string; status: string; detail: string }[]
    ).find((c) => c.name === "durability");
    expect(normalCheck?.status).toBe("warn");
    expect(normalCheck?.detail ?? "").toMatch(/^normal \(synchronous=NORMAL/);
    // Card GV53: over --server, the mode the server states on GET /viewer (the
    // session's client here is the in-process workspace's, opened under the
    // launch's mode, as engram serve --durability opens its own).
    for (const mode of ["full", "normal"] as const) {
      const served = await (
        await launched({ server: "http://127.0.0.1:9", durability: mode })
      ).call("engram_doctor");
      const servedCheck = (
        served.structured.checks as { name: string; status: string; detail: string }[]
      ).find((c) => c.name === "durability");
      // Normal is a warning over a server as it is on this machine's own log
      // (review of card GV53), with the same words for what a commit survives.
      expect(servedCheck?.status).toBe(mode === "full" ? "ok" : "warn");
      expect(servedCheck?.detail ?? "").toContain(
        `which states on GET /viewer that it commits under durability ${mode}`,
      );
      expect(servedCheck?.detail ?? "").toContain(durabilityWords(mode).survives);
      if (mode === "normal") {
        expect(servedCheck?.detail ?? "").toContain("not a power loss");
        expect(served.structured.warned).toBeGreaterThanOrEqual(1);
      }
    }
    // Every mode a server can state, by doctor's own status and words; the verdict is
    // recomputed, so the durability check failing here says no check failed.
    const judged = async (viewer: Parameters<typeof serversDurability>[2]) => {
      const answer = {
        ok: true,
        text: "engram_doctor: a check failed",
        structured: {
          verdict: "a check failed",
          exit: 1,
          failed: 1,
          warned: 0,
          checks: [
            { name: "log", status: "ok", detail: "sqlite" },
            { name: "durability", status: "fail", detail: "no log here" },
          ],
        },
      };
      const a = await serversDurability(answer, "http://127.0.0.1:9", viewer);
      expect(a.text).toBe("engram_doctor: every check passed");
      expect(a.structured).toMatchObject({ verdict: "every check passed", exit: 0, failed: 0 });
      const c = (a.structured.checks as { name: string; status: string; detail: string }[]).find(
        (x) => x.name === "durability",
      );
      return { status: c?.status, detail: c?.detail ?? "", warned: a.structured.warned };
    };
    expect(await judged({ answered: true, mode: "full" })).toMatchObject({
      status: "ok",
      warned: 0,
    });
    expect(await judged({ answered: true, mode: "normal" })).toMatchObject({
      status: "warn",
      warned: 1,
    });
    // A log kept in memory survives less than normal, so it is a warning too (final review of card GV53).
    const memory = await judged({ answered: true, mode: "memory" });
    expect(memory).toMatchObject({ status: "warn", warned: 1 });
    expect(memory.detail).toMatch(/nothing survives/);
    expect(await judged({ answered: true, mode: "other" })).toMatchObject({
      status: "warn",
      warned: 1,
    });
    // A server that states no mode (older than the field) leaves it the server's to state.
    const unstated = await judged({ answered: true });
    expect(unstated.status).toBe("skip");
    expect(unstated.detail).toMatch(/the server's to state.*does not state it on GET \/viewer/);
    // One that refused the question or could not be reached is not said to have answered it.
    const silent = await judged({ answered: false, why: "refused it (HTTP 401)" });
    expect(silent.status).toBe("skip");
    expect(silent.detail).toMatch(/the server's to state.*refused it \(HTTP 401\)/);
    expect(silent.detail).not.toMatch(/does not state/);
    // Card GV31: with disclosure, the declared list, as engram doctor --disclosure gives it.
    const declared = await call("engram_doctor", { disclosure: true });
    expect(declared.ok, declared.text).toBe(true);
    expect(declared.structured.disclosure).toEqual(DISCLOSURES);
    const discover = await call("engram_discover");
    expect(discover.ok, discover.text).toBe(true);
    const ropa = await call("engram_audit_ropa", { counts: true });
    expect(ropa.ok, ropa.text).toBe(true);
    expect(JSON.stringify(ropa)).not.toContain("locker");
  });

  it("installs the hook into the project's Claude Code settings, idempotently", async () => {
    const { call, project } = await launched({ seed: false });
    const r = await call("engram_hook_install", { harness: "claude-code" });
    expect(r.ok, r.text).toBe(true);
    const settings = readFileSync(join(project, ".claude", "settings.json"), "utf8");
    expect(settings).toContain("hook");
    const again = await call("engram_hook_install", { harness: "claude-code" });
    expect(again.ok, again.text).toBe(true);
    expect(readFileSync(join(project, ".claude", "settings.json"), "utf8")).toBe(settings);
  });
});

describe("the review's fix pass (findings E8.20-1 to E8.20-6)", () => {
  /** The refusal every protected place gets from an argument that may not name it. */
  const PROTECTED = /which this argument may not name/;

  it("E8.20-1: an import refuses a store file, the log, a secret, a key, the key file, an output and harness config", async () => {
    const l = await launched();
    const made = await l.call("engram_key_create", { source: "model" });
    secrets.push(readFileSync(made.structured.secret_file as string, "utf8").trim());
    const signing = await l.call("engram_signing_key_create");
    const audit = await l.call("engram_audit_export", {
      from: "2026-01-01T00:00:00.000Z",
      to: "2027-01-01T00:00:00.000Z",
      key: signing.structured.private_key_file as string,
    });
    writeFileSync(join(l.project, ".mcp.json"), "{}");
    const storeFile = join(l.root, readdirSync(l.root)[0] as string);
    const targets = [
      storeFile,
      l.db,
      `${l.db}-wal`,
      made.structured.secret_file as string,
      signing.structured.private_key_file as string,
      made.structured.keys_file as string,
      audit.structured.path as string,
      join(l.project, ".mcp.json"),
    ];
    for (const target of targets)
      for (const arg of ["file", "claude"]) {
        const r = await l.call("memory_import", { [arg]: target });
        expect(r.ok, `${arg} ${target}`).toBe(false);
        expect(r.text, `${arg} ${target}`).toMatch(PROTECTED);
      }
    // Nothing reached the plane: dana's own two memories are all a read shows.
    const events = logEvents(l.db).filter((e) => e.actor.startsWith("import:"));
    expect(events).toEqual([]);
  });

  it("E8.20-1: a key argument may name a key, and only a key argument", async () => {
    const l = await launched();
    const signing = await l.call("engram_signing_key_create");
    const priv = signing.structured.private_key_file as string;
    // passphrase_file is a key argument: it may name the key folder; its text is never answered.
    const export_ = await l.call("memory_export_subject", { passphrase_file: priv });
    expect(export_.ok, export_.text).toBe(true);
    expect(JSON.stringify(export_)).not.toMatch(/PRIVATE KEY/);
    // A content argument may not.
    const r = await l.call("engram_audit_export", {
      from: "2026-01-01T00:00:00.000Z",
      to: "2027-01-01T00:00:00.000Z",
      key: priv,
      viewer: "whole_log",
      declare: priv,
    });
    expect(r.ok).toBe(false);
    expect(r.text).toMatch(PROTECTED);
  });

  it("E8.20-2: no output replaces a file: the operator key, keys.json, .claude/settings.json and README.md (p4)", async () => {
    const l = await launched();
    const op = await l.call("engram_operator_key_create");
    const made = await l.call("engram_key_create", { source: "model" });
    secrets.push(readFileSync(made.structured.secret_file as string, "utf8").trim());
    secrets.push(
      (JSON.parse(readFileSync(op.structured.path as string, "utf8")) as { key: string }).key,
    );
    const hook = await l.call("engram_hook_install", { harness: "claude-code" });
    expect(hook.ok, hook.text).toBe(true);
    const readme = join(l.project, "README.md");
    writeFileSync(readme, "precious\n");
    const targets = [
      op.structured.path as string,
      made.structured.keys_file as string,
      join(l.project, ".claude", "settings.json"),
      readme,
    ];
    const signing = await l.call("engram_signing_key_create");
    const priv = signing.structured.private_key_file as string;
    for (const target of targets) {
      const before = readFileSync(target, "utf8");
      const outs: [string, Record<string, unknown>][] = [
        ["engram_log_checkpoint", { out: target }],
        ["memory_export_subject", { out: target }],
        [
          "engram_audit_export",
          {
            from: "2026-01-01T00:00:00.000Z",
            to: "2027-01-01T00:00:00.000Z",
            key: priv,
            out: target,
          },
        ],
        [
          "engram_audit_export",
          {
            from: "2026-01-01T00:00:00.000Z",
            to: "2027-01-01T00:00:00.000Z",
            key: priv,
            out: target,
            viewer: "whole_log",
          },
        ],
        ["memory_erase", { person: "person:dana", receipt: target, key: priv }],
      ];
      for (const [name, args] of outs) {
        const r = await l.call(name, args);
        expect(r.ok, `${name} over ${target}`).toBe(false);
        expect(readFileSync(target, "utf8"), `${name} over ${target}`).toBe(before);
      }
    }
    // The erasure was refused before anything was erased.
    expect(readdirSync(l.root).filter((f) => f.endsWith(".md"))).toHaveLength(2);
    // The key file still reads as one.
    expect((await l.call("engram_key_list")).ok).toBe(true);
  });

  it("E8.20-2: the erase plan names the receipt file it will create", async () => {
    const l = await launched();
    const signing = await l.call("engram_signing_key_create");
    const plan = await planOf(
      tool("memory_erase"),
      {
        person: "person:dana",
        receipt: "receipt.json",
        key: signing.structured.private_key_file as string,
      },
      l.ctx,
    );
    expect(plan.steps.join("; ")).toContain(
      `create the new file ${join(l.project, "receipt.json")}`,
    );
    // Its counts, of what the acting actor may see.
    expect(plan.steps).toContain("scopes: person:dana: 2 items you may see");
  });

  it("E8.20-3: a log at <home>/engram.db makes no tool folder of the home: ~/.ssh/id_ed25519 is refused", async () => {
    const l = await launched({ db: (home) => join(home, "engram.db") });
    const ssh = join(l.home, ".ssh", "id_ed25519");
    mkdirSync(dirname(ssh), { recursive: true });
    writeFileSync(ssh, "-----BEGIN OPENSSH PRIVATE KEY-----\nnot a real key\n");
    for (const arg of ["file", "claude"]) {
      const r = await l.call("memory_import", { [arg]: ssh });
      expect(r.ok, arg).toBe(false);
      expect(r.text, arg).toMatch(/lies outside the project/);
    }
    // The log itself is still the log tools' to open.
    const v = await l.call("engram_log_verify", { db: l.db });
    expect(v.ok, v.text).toBe(true);
  });

  it("E8.20-4: a user key is always the delegate's; an import actor's never user; secrets stay in their folders", async () => {
    const l = await launched({ seed: false });
    const user = await l.call("engram_key_create", { source: "user" });
    expect(user.ok, user.text).toBe(true);
    expect(user.structured.delegate).toBe(true);
    secrets.push(readFileSync(user.structured.secret_file as string, "utf8").trim());
    const held = JSON.parse(readFileSync(user.structured.keys_file as string, "utf8")) as {
      keys: { id: string; delegate?: boolean }[];
    };
    expect(held.keys.find((k) => k.id === user.structured.id)?.delegate).toBe(true);
    const importUser = await l.call("engram_key_create", { source: "user", for: "import" });
    expect(importUser.ok).toBe(false);
    expect(importUser.text).toMatch(/never user-sourced/);
    for (const [name, args] of [
      ["engram_key_create", { source: "model", secret_out: "agent-key.txt" }],
      ["engram_signing_key_create", { out: "signing.pem" }],
      ["engram_operator_key_create", { out: "op.key" }],
    ] as const) {
      const r = await l.call(name, args);
      expect(r.ok, name).toBe(false);
      expect(r.text, name).toMatch(/where a secret's file must go/);
    }
    expect(existsSync(join(l.project, "agent-key.txt"))).toBe(false);
  });

  it("the rotation's new key file is the one its plan named, though the clock moved", async () => {
    const home = await tempDir();
    const old = join(home, ".engram-keys", "old.key");
    expect((await cli(["operator-key", "create", "--out", old], { home })).code).toBe(0);
    const policy = join(await tempDir(), "shred.json");
    writeFileSync(policy, JSON.stringify({ ...loadPreset("medium"), erasure: { mode: "shred" } }));
    const l = await launched({
      policy,
      env: { ENGRAM_OPERATOR_KEY: old },
      allowPaths: [join(home, ".engram-keys")],
    });
    const plan = await planOf(tool("engram_operator_key_rotate"), {}, l.ctx);
    const planned = plan.resolved.out as string;
    // A minute later, as a second call within the token's five minutes would be.
    const later = "2026-10-25T12:01:00.000Z";
    l.ctx.io.now = () => later;
    const r = await l.call("engram_operator_key_rotate");
    expect(r.ok, r.text).toBe(true);
    expect(r.structured.key_file).toBe(planned);
    secrets.push((JSON.parse(readFileSync(planned, "utf8")) as { key: string }).key);
  });

  it("N2: a refused whole-log report or checkpoint leaves no file, and a retry writes it", async () => {
    const l = await launched();
    const signing = await l.call("engram_signing_key_create");
    const priv = signing.structured.private_key_file as string;
    const pub = signing.structured.public_key_file as string;
    const window = { from: "2026-01-01T00:00:00.000Z", to: "2027-01-01T00:00:00.000Z" };
    const report = join(l.project, "whole.json");
    // Refused by the command (its window is no time), and before the claim (a protected declare).
    for (const bad of [
      { ...window, from: "not a time" },
      { ...window, declare: l.db },
    ]) {
      const r = await l.call("engram_audit_export", {
        ...bad,
        key: priv,
        viewer: "whole_log",
        out: report,
      });
      expect(r.ok).toBe(false);
      expect(existsSync(report)).toBe(false);
    }
    const ok = await l.call("engram_audit_export", {
      ...window,
      key: priv,
      viewer: "whole_log",
      out: report,
    });
    expect(ok.ok, ok.text).toBe(true);
    expect(readFileSync(report, "utf8")).toMatch(/"payloadType"/);
    // A checkpoint refused by the command (a public key cannot sign), then retried.
    const cp = join(l.project, "cp.json");
    const refused = await l.call("engram_log_checkpoint", { key: pub, out: cp });
    expect(refused.ok).toBe(false);
    expect(existsSync(cp)).toBe(false);
    const done = await l.call("engram_log_checkpoint", { key: priv, out: cp });
    expect(done.ok, done.text).toBe(true);
    const v = await l.call("engram_log_verify", { key: pub, checkpoint: [cp] });
    expect(v.structured.verdict).toBe("OK");
  });

  it("N3: a claimed file is written through its handle: a link swapped in under its name gets nothing", async () => {
    const dir = await tempDir();
    const precious = join(dir, "precious.txt");
    writeFileSync(precious, "precious\n");
    const path = join(dir, "out.json");
    const claim = claimNew(path);
    // The name now leads elsewhere: a hard link to the precious file.
    rmSync(path);
    try {
      linkSync(precious, path);
    } catch {
      return; // no hard links on this file system
    }
    claim.write("the tool's output\n");
    expect(readFileSync(precious, "utf8")).toBe("precious\n");
    // Releasing leaves the name that is no longer the claim's.
    const second = claimNew(join(dir, "other.json"));
    rmSync(join(dir, "other.json"));
    linkSync(precious, join(dir, "other.json"));
    second.release();
    expect(existsSync(join(dir, "other.json"))).toBe(true);
    expect(readFileSync(precious, "utf8")).toBe("precious\n");
  });

  it("checkedPath returns the canonical path it checked", async () => {
    const l = await launched({ seed: false });
    const engramDir = join(l.home, ".engram");
    symlinkSync(engramDir, join(l.project, "dot"), "junction");
    const checked = checkedPath(l.ctx, "out", join(l.project, "dot", "exports", "b.jsonl"), "out");
    expect(checked).toBe(join(realpathSync.native(engramDir), "exports", "b.jsonl"));
  });

  it("a secret's folder is its owner's alone", async () => {
    const l = await launched({ seed: false });
    // N4: icacls by its full path and the user from the OS, whatever PATH and USERNAME say.
    const env = { PATH: process.env.PATH, USERNAME: process.env.USERNAME };
    process.env.PATH = "";
    process.env.USERNAME = "someone-else";
    let made: Awaited<ReturnType<typeof l.call>>;
    try {
      made = await l.call("engram_key_create", { source: "model" });
    } finally {
      process.env.PATH = env.PATH;
      process.env.USERNAME = env.USERNAME;
    }
    expect(made.ok, made.text).toBe(true);
    secrets.push(readFileSync(made.structured.secret_file as string, "utf8").trim());
    const folder = dirname(made.structured.secret_file as string);
    if (process.platform === "win32") {
      const acl = execFileSync("icacls", [folder], { encoding: "utf8" });
      expect(acl).not.toMatch(/BUILTIN|Everyone|Authenticated Users|NT AUTHORITY/);
      expect(acl.toLowerCase()).toContain(userInfo().username.toLowerCase());
      const file = execFileSync("icacls", [made.structured.secret_file as string], {
        encoding: "utf8",
      });
      expect(file).not.toMatch(/BUILTIN|Everyone|Authenticated Users|NT AUTHORITY/);
    } else expect(statSync(folder).mode & 0o777).toBe(0o700);
  });
});

describe("secrets", () => {
  it("no answer of the suite carried a key, a private key or memory content", () => {
    expect(answers.length).toBeGreaterThan(20);
    expect(secrets.length).toBeGreaterThan(5);
    for (const { tool: name, answer } of answers) {
      const text = JSON.stringify(answer);
      for (const s of secrets) expect(text, name).not.toContain(s);
      expect(text, name).not.toMatch(/PRIVATE KEY/);
      // The memory's words, and its code as a word of its own: the digits
      // alone also turn up inside a random sha256 or id (card GV49).
      expect(text, name).not.toContain("locker code");
      expect(text, name).not.toMatch(/\b4417\b/);
    }
  });
});
