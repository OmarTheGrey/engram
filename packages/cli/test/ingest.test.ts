// Card TW21's CLI surface: `engram ingest scan | stage` beyond the acceptance
// test (packages/ingest/test/sessions.test.ts), and its review fix pass. The
// source cache is the person's data outside the log (the twin plan's rule
// 10), tied to one log by the log's own id (finding 2): an offboarding, by
// `engram erase` and by POST /erase, deletes the person's folder of that
// log's cache, counts its files in the report and the signed receipt, and
// leaves another person's and another log's; a deletion that fails fails the
// command (finding 6). An agent's stage is its own content and never stops
// the person staging the same prompts (finding 1). A prompt holding personal
// data is left out by the screen (finding 4). A session file outside its
// harness's folders needs --allow-outside, and --dry-run writes nothing
// (finding 8). A stage over a server is refused; a second stage of the same
// prompts stages nothing. A temporary home, project, files store and SQLite
// log only.
import { createHash, createPrivateKey, createPublicKey } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Readable } from "node:stream";
import { describe, expect, it } from "vitest";
import { connect } from "../src/connect.ts";
import { stageSources } from "../src/ingest.ts";
import type { Io } from "../src/run.ts";
import { cli, logEvents, NOW, REPO, tempDir } from "./helpers.ts";

const SESSIONS = join(REPO, "fixtures/ingest/sessions");
const ALLOW = "--allow-outside";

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

/** Every log's cache folders under the ingest root. */
const logCaches = (cache: string) =>
  existsSync(cache) ? readdirSync(cache).map((d) => join(cache, d)) : [];
/** The files of a person's cache, across every log's folder. */
const personFiles = (cache: string, who: string) =>
  logCaches(cache).flatMap((d) =>
    existsSync(join(d, `person%3A${who}`)) ? readdirSync(join(d, `person%3A${who}`)) : [],
  );

let n = 0;
const ioAt = (p: Awaited<ReturnType<typeof place>>): Io => ({
  out: () => undefined,
  err: () => undefined,
  cwd: p.project,
  home: p.home,
  now: () => NOW,
  newId: () => `01970000-0000-7000-8000-${String(++n).padStart(12, "0")}`,
  env: {},
  nodeVersion: process.versions.node,
  repo: undefined,
});

/** A pi session file under `dir`, holding `prompts` typed by the person. */
function piSession(dir: string, name: string, prompts: string[]) {
  mkdirSync(dir, { recursive: true });
  const head = { type: "session", version: 3, id: name, timestamp: "2026-09-30T11:00:00.000Z" };
  const rows = prompts.map((text, i) => ({
    type: "message",
    id: `e${i}`,
    parentId: null,
    timestamp: "2026-09-30T11:00:01.000Z",
    message: { role: "user", content: text },
  }));
  writeFileSync(
    join(dir, `${name}.jsonl`),
    `${[head, ...rows].map((r) => JSON.stringify(r)).join("\n")}\n`,
  );
}

describe("engram ingest stage", () => {
  it("keeps the allowed rows in the person's source cache, and a second stage writes nothing new", async () => {
    const p = await place();
    const first = await cli(
      ["ingest", "stage", join(SESSIONS, "pi"), ALLOW, ...p.store, ...p.as("dana")],
      p.at,
    );
    expect(first.code, first.out + first.err).toBe(0);
    expect(first.out).toContain("2 staged as candidates");
    expect(first.out).toContain("warning: the policy (preset.medium) turns no content guard on");
    expect(personFiles(p.cache, "dana")).toHaveLength(1);
    const again = await cli(
      ["ingest", "stage", join(SESSIONS, "pi"), ALLOW, ...p.store, ...p.as("dana"), "--json"],
      p.at,
    );
    expect(again.code).toBe(0);
    expect(JSON.parse(again.out)).toMatchObject({ staged: 0, skipped: { already_staged: 2 } });
  });

  it("is refused over a server, since the cache is tied to the log opened in process", async () => {
    const p = await place();
    const flag = await cli(
      ["ingest", "stage", SESSIONS, ...p.store, ...p.as("dana"), "--server", "http://127.0.0.1:9"],
      p.at,
    );
    expect(flag.code).toBe(2);
    expect(flag.err).toContain("runs where the log is opened in process");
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

describe("an agent's stage never stops the person's (finding 1)", () => {
  it("an agent stages first, as model, and caches nothing; the person then stages the same prompts as import", async () => {
    const p = await place();
    const io = ioAt(p);
    const flags = { db: p.db, root: p.root, owner: "dana" };
    const conn = connect(
      io,
      flags,
      () => ({ ...flags, requireStore: true }),
      (ws) => ws.open(),
    );
    try {
      const ws = conn.workspace as NonNullable<typeof conn.workspace>;
      const agent = await stageSources(
        conn.client,
        { id: "person:dana", level: "person", memberships: ["person:dana"], source: "model" },
        {
          paths: [join(SESSIONS, "pi")],
          cwd: p.project,
          harness: { home: p.home, env: {} },
          scope: "person:dana",
          minChars: 12,
          confidence: 0.7,
          allowOutside: true,
          dryRun: false,
          cache: undefined,
          policy: ws.policy,
          newId: io.newId,
          now: io.now,
        },
      );
      expect(agent.decisions.map((d) => d.kind)).toEqual(["model", "model"]);
      expect(agent.cache).toBeNull();
    } finally {
      conn.close();
    }
    expect(personFiles(p.cache, "dana")).toEqual([]);
    const person = await cli(
      ["ingest", "stage", join(SESSIONS, "pi"), ALLOW, ...p.store, ...p.as("dana"), "--json"],
      p.at,
    );
    const report = JSON.parse(person.out);
    expect(report.skipped.already_staged).toBe(0);
    expect(report.decisions.map((d: { kind: string }) => d.kind)).toEqual(["import", "import"]);
    expect(report.staged).toBe(2);
    expect(personFiles(p.cache, "dana")).toHaveLength(1);
  });
});

describe("the cache is tied to its log (finding 2)", () => {
  it("two logs under one home each stage their own, and erasing one leaves the other's cache", async () => {
    const a = await place(false);
    const b = { ...a, db: join(a.project, "logs", "other.db") };
    b.store = ["--root", join(a.project, "mem2"), "--db", b.db];
    mkdirSync(join(a.project, "mem2"));
    for (const w of [a, b]) {
      const r = await cli(
        ["ingest", "stage", join(SESSIONS, "pi"), ALLOW, ...w.store, ...w.as("dana"), "--json"],
        w.at,
      );
      expect(JSON.parse(r.out).staged, r.out).toBe(2);
    }
    expect(logCaches(a.cache)).toHaveLength(2);
    const erased = await cli(
      ["erase", "--person", "person:dana", ...b.store, ...b.as("dana"), "--json"],
      b.at,
    );
    expect(erased.code, erased.out + erased.err).toBe(0);
    expect(JSON.parse(erased.out).outside_log).toEqual({ ingest_cache_files: 1 });
    expect(personFiles(a.cache, "dana")).toHaveLength(1);
  });
});

describe("the screen (finding 4)", () => {
  it("leaves out a prompt holding personal data, counted by rule, never written or cached; scan counts it first", async () => {
    const p = await place();
    const dir = join(p.project, "sessions");
    piSession(dir, "s-pii", [
      "Send the minutes to dana.example@example.test before Friday.",
      "Keep the minutes short and in plain words.",
    ]);
    const scan = await cli(["ingest", "scan", dir, "--json"], p.at);
    expect(JSON.parse(scan.out).would_skip.screened).toEqual({ "pii/email": 1 });
    const r = await cli(
      ["ingest", "stage", dir, ALLOW, ...p.store, ...p.as("dana"), "--json"],
      p.at,
    );
    const report = JSON.parse(r.out);
    expect(report.staged).toBe(1);
    expect(report.skipped.screened).toEqual({ "pii/email": 1 });
    for (const e of logEvents(p.db)) expect(JSON.stringify(e)).not.toContain("example.test");
  });
});

describe("a session file outside its harness's folders, and the dry run (finding 8)", () => {
  it("is staged only with --allow-outside; the dry run lists each prompt's file and place and writes nothing", async () => {
    const p = await place();
    const outside = await cli(
      ["ingest", "stage", join(SESSIONS, "pi"), ...p.store, ...p.as("dana"), "--json"],
      p.at,
    );
    expect(outside.code).toBe(1);
    expect(JSON.parse(outside.out)).toMatchObject({ staged: 0, skipped: { outside: 2 } });
    const dry = await cli(
      ["ingest", "stage", join(SESSIONS, "pi"), ALLOW, "--dry-run", ...p.store, ...p.as("dana")],
      p.at,
    );
    expect(dry.code, dry.err).toBe(0);
    expect(dry.out).toContain("2 prompts would be staged as candidates; nothing staged or cached");
    expect(dry.out).toMatch(
      /would stage .*pi.*\.jsonl file:2026-09-30T11-00-00-000Z_0198a3c2-4000-7000-8000-000000000001\.jsonl\/entry:e003: Prefer the existing logger/,
    );
    expect(dry.out).toMatch(/source: .*\.jsonl {2}\d+(\.\d)? (bytes|KiB) {2}modified \d{4}-/);
    expect(logEvents(p.db).filter((e) => e.op === "write")).toEqual([]);
    expect(logCaches(p.cache)).toEqual([]);
    // Inside pi's own folder, no flag is needed.
    piSession(join(p.home, ".pi", "agent", "sessions", "--repo--"), "s-in", [
      "A prompt typed in pi on this machine.",
    ]);
    const inside = await cli(
      [
        "ingest",
        "stage",
        join(p.home, ".pi", "agent", "sessions"),
        ...p.store,
        ...p.as("dana"),
        "--json",
      ],
      p.at,
    );
    expect(inside.code, inside.out).toBe(0);
    expect(JSON.parse(inside.out).staged).toBe(1);
  });
});

/** An Ed25519 key pair in PEM files, from a fixed seed (no randomness in the test). */
function keys(dir: string) {
  const raw = createHash("sha256").update("tw21-operator").digest();
  const der = Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), raw]);
  const privateKey = createPrivateKey({ key: der, format: "der", type: "pkcs8" });
  const priv = join(dir, "operator.key.pem");
  const pub = join(dir, "operator.pub.pem");
  writeFileSync(priv, privateKey.export({ type: "pkcs8", format: "pem" }));
  writeFileSync(pub, createPublicKey(privateKey).export({ type: "spki", format: "pem" }));
  return { priv, pub };
}

describe("the source cache is erased with the person (findings 2 and 6)", () => {
  for (const inDotEngram of [true, false])
    it(`engram erase deletes the person's cache and no other's (log ${inDotEngram ? "in" : "outside"} .engram)`, async () => {
      const p = await place(inDotEngram);
      for (const [who, source] of [
        ["dana", "pi"],
        ["dana", "claude-export"],
        ["bob", "codex"],
      ] as const) {
        const r = await cli(
          ["ingest", "stage", join(SESSIONS, source), ALLOW, ...p.store, ...p.as(who)],
          p.at,
        );
        expect(r.code, r.out).toBe(0);
      }
      expect(personFiles(p.cache, "dana")).toHaveLength(2);
      const erased = await cli(
        ["erase", "--person", "person:dana", ...p.store, ...p.as("dana"), "--json"],
        p.at,
      );
      expect(erased.code, erased.out + erased.err).toBe(0);
      expect(JSON.parse(erased.out).outside_log).toEqual({ ingest_cache_files: 2 });
      expect(personFiles(p.cache, "dana")).toEqual([]);
      expect(personFiles(p.cache, "bob")).toHaveLength(1);
    });

  it("the signed receipt names the cache it deleted, and the receipt still verifies", async () => {
    const p = await place();
    await cli(["ingest", "stage", join(SESSIONS, "pi"), ALLOW, ...p.store, ...p.as("dana")], p.at);
    const k = keys(p.project);
    const receipt = join(p.project, "receipt.json");
    const erased = await cli(
      [
        "erase",
        "--person",
        "person:dana",
        ...p.store,
        ...p.as("dana"),
        "--receipt",
        receipt,
        "--key",
        k.priv,
      ],
      p.at,
    );
    expect(erased.code, erased.out + erased.err).toBe(0);
    expect(erased.out).toContain("ingest source cache: 1 files deleted");
    expect(erased.out).toContain("ingest-cache (outside the log: 1 files deleted)");
    const envelope = JSON.parse(readFileSync(receipt, "utf8"));
    const statement = JSON.parse(Buffer.from(envelope.payload, "base64").toString("utf8"));
    expect(statement.predicate.targets).toContainEqual({
      kind: "outside",
      name: "ingest-cache",
      files_deleted: 1,
    });
    expect(
      statement.predicate.cannot_prove.some((c: { target: string }) => c.target === "ingest-cache"),
    ).toBe(true);
    const verified = await cli(
      ["verify-receipt", "--receipt", receipt, "--db", p.db, "--key", k.pub],
      p.at,
    );
    expect(verified.out + verified.err).not.toMatch(/FAILED/);
  });

  it("a cache the erasure cannot delete fails the command and is named in the report", async () => {
    const p = await place();
    await cli(["ingest", "stage", join(SESSIONS, "pi"), ALLOW, ...p.store, ...p.as("dana")], p.at);
    // The person's folder replaced by a file of the same name: listing it fails.
    const [logCache] = logCaches(p.cache);
    const folder = join(logCache as string, "person%3Adana");
    for (const f of readdirSync(folder)) writeFileSync(join(folder, f), "");
    const { rmSync } = await import("node:fs");
    rmSync(folder, { recursive: true });
    writeFileSync(folder, "not a folder");
    const erased = await cli(
      ["erase", "--person", "person:dana", ...p.store, ...p.as("dana"), "--json"],
      p.at,
    );
    expect(erased.code).toBe(1);
    const report = JSON.parse(erased.out);
    expect(report.outside_log.ingest_cache_error).toBeDefined();
    expect(report.not_reached.some((x: string) => x.includes("ingest source cache"))).toBe(true);
  });

  it("POST /erase deletes it too, and says how many files", async () => {
    const p = await place();
    await cli(["ingest", "stage", join(SESSIONS, "pi"), ALLOW, ...p.store, ...p.as("dana")], p.at);
    const io = ioAt(p);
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
    expect(personFiles(p.cache, "dana")).toEqual([]);
  });

  it("an erasure the plane denies deletes nothing of the cache", async () => {
    const p = await place();
    await cli(["ingest", "stage", join(SESSIONS, "pi"), ALLOW, ...p.store, ...p.as("dana")], p.at);
    const denied = await cli(
      ["erase", "--person", "person:dana", ...p.store, ...p.as("mallory")],
      p.at,
    );
    expect(denied.code).toBe(1);
    expect(personFiles(p.cache, "dana")).toHaveLength(1);
  });
});

describe("two sources with the same locators", () => {
  it("are told apart by their hash: each allowed row is cached once, under its own source", async () => {
    const p = await place();
    piSession(join(p.project, "a"), "s", ["The first session's own prompt."]);
    piSession(join(p.project, "b"), "s", ["The second session's own prompt."]);
    const r = await cli(
      [
        "ingest",
        "stage",
        join(p.project, "a"),
        join(p.project, "b"),
        ALLOW,
        ...p.store,
        ...p.as("dana"),
        "--json",
      ],
      p.at,
    );
    expect(r.code, r.out).toBe(0);
    const report = JSON.parse(r.out);
    expect(report.staged).toBe(2);
    expect(Object.keys(report.id_map)).toHaveLength(2);
    expect(personFiles(p.cache, "dana")).toHaveLength(2);
  });
});

// Card TW22's review fix pass: what others wrote is staged only after the
// person confirms she may record it, and then as `external`, which every
// shipped policy but medium-trust refuses in a person scope: the deny is
// pinned here, policy by policy, with the report saying why. A dry run's
// pseudonyms go to stderr, for the person alone.
describe("engram ingest stage --include-received (card TW22)", () => {
  const MAIL = join(REPO, "fixtures/ingest/mail");
  const POLICIES = {
    strict: "strict",
    medium: "medium",
    permissive: "permissive",
    twin: join(REPO, "packages/pi-package/profiles/twin.yaml"),
    knowledge: join(REPO, "packages/pi-package/profiles/knowledge.yaml"),
  };
  const stage = (p: Awaited<ReturnType<typeof place>>, extra: string[], stdin?: string) =>
    cli(
      [
        ...["ingest", "stage", join(MAIL, "thread.mbox"), "--me", "dana@example.org"],
        ...p.store,
        ...p.as("dana"),
        ...extra,
      ],
      { ...p.at, ...(stdin === undefined ? {} : { stdin: Readable.from([stdin]) }) },
    );

  for (const [name, policy] of Object.entries(POLICIES))
    it(`is denied by the gate under ${name}, the report saying why, and exits 1`, async () => {
      const p = await place();
      const r = await stage(p, ["--include-received", "--yes", "--policy", policy, "--json"]);
      expect(r.code, r.err).toBe(1);
      const report = JSON.parse(r.out);
      expect(report.external_denied).toBe(1);
      expect(
        (report.decisions as { decision: string; kind: string }[]).filter(
          (d) => d.decision === "deny",
        ),
      ).toHaveLength(1);
      expect(report.warnings.join("\n")).toMatch(
        /the gate denied 1 row of others' words \(kind external\): the policy .* does not admit kind external in a person scope/,
      );
      // The person's own mail is still staged.
      expect(report.staged).toBe(2);
    });

  it("is admitted under medium-trust, the one shipped policy whose person scope takes external", async () => {
    const p = await place();
    const policy = join(REPO, "packages/core/policies/medium-trust.yaml");
    const r = await stage(p, ["--include-received", "--yes", "--policy", policy, "--json"]);
    expect(r.code, r.err).toBe(0);
    expect(JSON.parse(r.out)).toMatchObject({ staged: 3, external_denied: 0 });
  });

  it("asks before staging: no answer or another answer stages nothing, yes goes on", async () => {
    const p = await place();
    const none = await stage(p, ["--include-received"]);
    expect(none.code).toBe(2);
    expect(none.err).toMatch(/not confirmed, so nothing was staged/);
    expect(existsSync(p.db)).toBe(false);
    const no = await stage(p, ["--include-received"], "no\n");
    expect(no.code).toBe(2);
    expect(no.err).toMatch(/Do you have their consent to record it\?/);
    expect(existsSync(p.db)).toBe(false);
    const yes = await stage(p, ["--include-received"], "yes\n");
    expect(yes.code).toBe(1);
    expect(yes.out).toMatch(/2 staged as candidates, 1 denied/);
    expect(yes.out).toMatch(/warning: the gate denied 1 row of others' words/);
    // --yes alone is refused, and a dry run is not asked.
    expect((await stage(p, ["--yes"])).code).toBe(2);
    expect((await stage(p, ["--include-received", "--dry-run"])).code).toBe(0);
  });

  it("prints a dry run's pseudonyms to stderr only, never to stdout or --json", async () => {
    const p = await place();
    const r = await stage(p, ["--dry-run", "--json"]);
    expect(r.code, r.err).toBe(0);
    expect(r.err).toMatch(/pseudonyms of this dry run, for you alone/);
    expect(r.err).toMatch(/\[email-1\]\s+lee\.park@example\.com/);
    expect(r.out).not.toContain("lee.park@example.com");
    expect(r.out).toContain("[email-1]");
  });
});
