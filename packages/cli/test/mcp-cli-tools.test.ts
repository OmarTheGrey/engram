// Card E8.20, Phase B: the CLI's tools through an MCP client on the agent
// profile, as `engram mcp` serves them (ADR 0062, ADR 0060 decision 12). On a
// temporary home, project, files store and SQLite log, never a real one:
// the listing (annotations, toolsets, descriptions within their budget and
// naming only tools of their own toolset or core, instructions under theirs);
// `--toolsets` trimming them; each irreversible act two calls with a confirm
// token bound to its arguments; governance acts made as the authority actor
// and attested as delegated, content as the content actor; under
// `--authority model` the plane's deny or a refusal; errors with their
// `next:` lines; secrets never in a result; and the leak probe: every CLI
// tool run as a non-member of dana's scopes carries none of her canaries.
// Card TW62 added two routes left to the CLI, each a person act: the
// person's import (memory_import with as_person, a content tool that then
// acts through the authority client) and the record of a key that outranks
// the agent (engram_key_create); the key tool's description was shortened to
// keep its budget.
import { spawnSync } from "node:child_process";
import { generateKeyPairSync } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { type Actor, allEvents, openSqlite } from "@engram/core";
import { listenGateway } from "@engram/gateway";
import {
  AGENT_TOOLS,
  INSTRUCTIONS_BUDGET,
  type McpOptions,
  ROUTE_TOOLS,
  ROUTES_LEFT_OUT,
  ROUTES_TO_CLI_TOOLS,
  TOOLSETS,
} from "@engram/mcp";
import { createEngramClient } from "@engram/sdk";
import { attestations, listen, openWorkspace, ROUTE_ACTS, ROUTES } from "@engram/server";
import { afterEach, describe, expect, it } from "vitest";
import { fakeUpstream } from "../../gateway/test/fake-upstream.ts";
import {
  type AgentWorkspace,
  agentClient,
  askingAgentClient,
} from "../../mcp/test/agent-helpers.ts";
import { at, classify, fill, skillLoops } from "../../mcp/test/skill-calls.ts";
import { connect } from "../src/connect.ts";
import { mcpExtraTools } from "../src/mcp-tools.ts";
import { command, helpText, parseOptions } from "../src/registry.ts";
import type { Io } from "../src/run.ts";
import { CLI_TOOLS } from "../src/tools/index.ts";
import { cli, NOW, REPO, tempDir } from "./helpers.ts";

const DANA: Actor = { id: "person:dana", level: "person", memberships: ["person:dana", "team:x"] };
const MALLORY: Actor = { id: "person:mallory", level: "person", memberships: ["person:mallory"] };
/** dana's canaries: a nonce each, written through the plane. */
const CANARIES = ["nonce-7f3a91 the locker code", "nonce-c4e2d8 the team's vault phrase"];
const PROBES: Io["doctorProbes"] = {
  "adapter mem0": async () => ["ok", "a fixture probe"],
  "adapter letta": async () => ["ok", "a fixture probe"],
};
const CLI_NAMES = CLI_TOOLS.map((t) => t.name);
const GIT = spawnSync("git", ["--version"], { encoding: "utf8" });
/** Why the git tool test is skipped, or empty: card TW23's sources need git on the path. */
const NO_GIT = GIT.status !== 0 ? `no git on the path (${GIT.error?.message ?? GIT.stderr})` : "";
/** `s` as a literal in a regular expression. */
const literal = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const open: { close(): void }[] = [];
afterEach(() => {
  for (const c of open.splice(0)) c.close();
});

let ids = 0;
/**
 * dana's workspace: a temporary home whose .engram folder holds the log, a
 * project holding the files store, her canaries (one in her person scope,
 * one in team:x) and a team note an erasure leaves; then an MCP client on
 * the agent profile with the CLI's tools bound to that launch, as `actor`.
 */
async function served(
  actor: Actor = DANA,
  options: Partial<McpOptions> = {},
  env = {},
  allowPaths: string[] = [],
) {
  const home = await tempDir();
  const project = await tempDir();
  const db = join(home, ".engram", "engram.db");
  const root = join(project, "mem");
  mkdirSync(join(home, ".engram"), { recursive: true });
  mkdirSync(root);
  const write = async (content: string, scope = "person:dana") => {
    const w = await cli(
      [
        ...["write", "--root", root, "--owner", "dana", "--db", db, "--content", content],
        ...["--scope", scope, "--member", "person:dana", "--member", "team:x"],
      ],
      { home, cwd: project, env },
    );
    expect(w.code, w.err).toBe(0);
  };
  await write(CANARIES[0] as string);
  await write(CANARIES[1] as string, "team:x");
  const io: Io = {
    out: () => undefined,
    err: () => undefined,
    cwd: project,
    home,
    now: () => NOW,
    newId: () => `01950000-0000-7000-8000-${String(++ids).padStart(12, "0")}`,
    env,
    nodeVersion: process.versions.node,
    repo: undefined,
    doctorProbes: PROBES,
  };
  const flags = { db, root, owner: "dana" };
  const conn = connect(
    io,
    flags,
    () => ({ ...flags, requireStore: false }),
    (ws) => ws.open(),
  );
  open.push(conn);
  const extraTools = mcpExtraTools({ io, flags, allowPaths });
  const ws = { client: conn.client, newId: io.newId } as AgentWorkspace;
  const mcp = await agentClient(ws, actor, { extraTools, ...options });
  const log = () => (conn.workspace as NonNullable<typeof conn.workspace>).deps.db;
  /** A second session on the same launch whose client declares form elicitation and answers `answer` (card TW62). */
  const asking = (answer: "accept" | "decline") =>
    askingAgentClient(ws, answer, actor, { extraTools, ...options });
  const workspace = conn.workspace as NonNullable<typeof conn.workspace>;
  return { ...mcp, home, project, db, root, log, extraTools, write, asking, workspace };
}

const listing = async (mcp: Awaited<ReturnType<typeof served>>["mcp"]) =>
  (await mcp.listTools()).tools as {
    name: string;
    description: string;
    annotations: Record<string, unknown>;
  }[];

/**
 * The routes a content tool reaches only as the person's act (card TW62):
 * with as_person, through the authority client, on a plan.
 */
const AS_PERSON_ROUTES: Readonly<Record<string, string>> = { importAsPerson: "memory_import" };

describe("the listing", () => {
  it("lists every CLI tool after the built-in ones, each annotated, closed-world", async () => {
    const { mcp } = await served();
    const tools = await listing(mcp);
    const names = tools.map((t) => t.name);
    expect(names.slice(-CLI_NAMES.length)).toEqual(CLI_NAMES);
    for (const t of tools.filter((t) => CLI_NAMES.includes(t.name)))
      expect(t.annotations).toMatchObject({
        title: expect.any(String),
        readOnlyHint: expect.any(Boolean),
        destructiveHint: expect.any(Boolean),
        idempotentHint: expect.any(Boolean),
        openWorldHint: false,
      });
  });

  it("keeps each description short and naming only tools of its own toolset or core; the budget holds", async () => {
    const { extraTools } = await served();
    const toolset = new Map(
      [...AGENT_TOOLS, ...extraTools].map((t) => [t.name, t.toolset] as const),
    );
    let total = 0;
    for (const t of extraTools) {
      total += t.description.length;
      expect(t.description.length, t.name).toBeLessThanOrEqual(300);
      expect(t.description, t.name).not.toMatch(/[–—]/);
      for (const named of t.description.match(/\b(?:memory|engram)_[a-z_]+/g) ?? []) {
        const set = toolset.get(named);
        expect(set, `${t.name} names ${named}`).toBeDefined();
        expect(["core", t.toolset], `${t.name} names ${named}`).toContain(set);
      }
    }
    // The CLI tools' descriptions together, beside the built-in 6,500 (ADR 0060 decision 2).
    // Raised from 4,500 to 4,650 by card GV19, whose engram_log_rebuild did not
    // fit beside card GV18's tools (ADR 0060's amendment of 2026-12-24), and
    // to 4,850 by card GV36, whose engram_gateway_probe takes 202 (its
    // amendment of 2026-12-26).
    expect(total).toBeLessThanOrEqual(4_850);
  });

  it("every route the agent profile leaves to the CLI has its CLI tool, and every route has a tool", async () => {
    const { mcp } = await served();
    const names = (await listing(mcp)).map((t) => t.name);
    expect(ROUTES_TO_CLI_TOOLS).toMatchObject({
      importAsPerson: "memory_import",
      recordKey: "engram_key_create",
    });
    for (const [route, tool] of Object.entries(ROUTES_TO_CLI_TOOLS)) {
      expect(CLI_NAMES, route).toContain(tool);
      expect(names, route).toContain(tool);
      const cliTool = CLI_TOOLS.find((t) => t.name === tool);
      if (route in AS_PERSON_ROUTES) {
        // Card TW62: an import is this session's own content, and with
        // as_person the person's act on its authority route.
        expect(AS_PERSON_ROUTES[route], route).toBe(tool);
        expect(cliTool?.authority, route).toBe(false);
        expect(ROUTE_ACTS[route], route).toBe("authority");
        const properties = (cliTool?.inputSchema.properties ?? {}) as Record<
          string,
          { type?: string }
        >;
        expect(properties.as_person?.type, route).toBe("boolean");
        continue;
      }
      // Card TW38: the tool acts on its route's side of ADR 0060's division.
      expect(cliTool?.authority ? "authority" : "content", route).toBe(ROUTE_ACTS[route]);
    }
    for (const r of ROUTES)
      if (!(r.id in ROUTES_LEFT_OUT))
        expect(names, r.id).toContain(ROUTE_TOOLS[r.id] ?? ROUTES_TO_CLI_TOOLS[r.id]);
  });

  it("the instructions stay within their budget with the CLI tools listed", async () => {
    const { mcp } = await served();
    const text = mcp.getInstructions() ?? "";
    expect(text.length).toBeGreaterThan(0);
    expect(text.length).toBeLessThanOrEqual(INSTRUCTIONS_BUDGET);
  });

  it("the --toolsets help names every toolset of the agent profile and the CLI (card GV50, item 1)", () => {
    const mcp = command("mcp");
    const flagHelp = mcp === undefined ? "" : (parseOptions(mcp).toolsets?.help ?? "");
    const block = helpText();
    const start = block.indexOf("  --toolsets <list>");
    const toolsetsHelp = block.slice(start, block.indexOf("  --allow-path", start));
    const cliSets = [...new Set(CLI_TOOLS.map((t) => t.toolset))];
    for (const name of [...TOOLSETS, ...cliSets]) {
      expect(flagHelp, name).toMatch(new RegExp(`\\b${name}\\b`));
      expect(toolsetsHelp, name).toMatch(new RegExp(`\\b${name}\\b`));
    }
  });

  it("--toolsets keys lists core and the key tools only", async () => {
    const { mcp } = await served(DANA, { toolsets: ["keys"] });
    const names = (await listing(mcp)).map((t) => t.name);
    expect(names.filter((n) => CLI_NAMES.includes(n))).toEqual([
      "engram_key_create",
      "engram_key_list",
      "engram_key_revoke",
      "engram_operator_key_create",
      "engram_operator_key_rotate",
      "engram_signing_key_create",
    ]);
    expect(names).toContain("memory_context");
    expect(names).not.toContain("memory_erase");
  });
});

describe("through the MCP client", () => {
  it("a key is made, its secret in a file and never in the result", async () => {
    const { call } = await served();
    const made = await call("engram_key_create", { source: "model" });
    expect(made.isError, made.text).toBe(false);
    const secret = readFileSync(made.structured.secret_file as string, "utf8").trim();
    expect(made.text).not.toContain(secret);
    expect(JSON.stringify(made.structured)).not.toContain(secret);
    const list = await call("engram_key_list");
    expect(JSON.stringify(list)).not.toContain(secret);
  });

  // Card GV3's review, finding 5: the projection check through the same tool.
  it("engram_log_verify with projection rebuilds the projection from the events and answers OK, then DIFFERS on a tampered grant row", async () => {
    const { call, db } = await served();
    const ok = await call("engram_log_verify", { projection: true });
    expect(ok.isError, ok.text).toBe(false);
    expect(ok.structured.verdict).toBe("OK");
    const handle = openSqlite(db);
    try {
      handle
        .prepare(
          "INSERT INTO item_grants (item_id, pos, holder, class, expires) SELECT id, 99, 'person:eve', NULL, NULL FROM items LIMIT 1",
        )
        .run();
    } finally {
      handle.close();
    }
    const bad = await call("engram_log_verify", { projection: true });
    expect(bad.structured.verdict).toBe("DIFFERS");
    expect(bad.structured.first).toMatchObject({ table: "item_grants", column: "row" });
  });

  it("an erasure is two calls: a plan and a token bound to its arguments, then the act, attested as delegated", async () => {
    const { call, log } = await served();
    const first = await call("memory_erase", { person: "person:dana" });
    expect(first.structured.outcome).toBe("plan");
    expect(String(first.structured.plan)).toMatch(
      /offboard person:dana as person:dana \(source user\)/,
    );
    expect(String(first.structured.plan)).toMatch(/cannot be undone/);
    // A token confirms exactly the plan it came with.
    const other = await call("memory_erase", {
      person: "person:dana",
      reclaim: true,
      confirm: first.structured.confirm,
    });
    expect(other.isError).toBe(true);
    expect(other.text).toMatch(/issued for another call/);
    expect(other.text).toMatch(/next: call the tool again without confirm/);
    const plan = await call("memory_erase", { person: "person:dana" });
    const done = await call("memory_erase", {
      person: "person:dana",
      confirm: plan.structured.confirm,
    });
    expect(done.isError, done.text).toBe(false);
    expect(done.structured).toMatchObject({ decision: "allow", erased: 1 });
    // Each event of the offboarding is attested as the delegate's act.
    const erased = allEvents(log()).filter((e) => e.policy_id.startsWith("engram/offboard/"));
    const rows = attestations(log());
    expect(erased.length).toBeGreaterThan(0);
    for (const e of erased)
      expect(rows.find((r) => r.event_id === e.id)).toMatchObject({
        method: "delegated",
        surface: "mcp_stdio",
        actor: "person:dana",
      });
  });

  // Card GV69: the erasure has committed when its receipt is put in place.
  it("a receipt that cannot be put in place is said beside the erasure's report, and the claimed file goes", async () => {
    const { call, project, workspace } = await served();
    const { privateKey } = generateKeyPairSync("ed25519");
    const key = join(project, "key.pem");
    writeFileSync(key, privateKey.export({ type: "pkcs8", format: "pem" }));
    const receipt = join(project, "receipt.json");
    const { adapter } = workspace.deps;
    const list = adapter.list;
    adapter.list = async (scope) => {
      // Taken after the tool checked it: the sweep follows the erasure.
      mkdirSync(join(project, `.receipt.json.${process.pid}.tmp`), { recursive: true });
      return list.call(adapter, scope);
    };
    const args = { person: "person:dana", receipt, key };
    const plan = await call("memory_erase", args);
    const done = await call("memory_erase", { ...args, confirm: plan.structured.confirm });
    expect(done.isError).toBe(true);
    expect(done.text).toContain("offboarded person:dana: 1 items erased");
    expect(done.text).toContain("the receipt was not written");
    expect(done.structured).toMatchObject({ decision: "allow", erased: 1, receipt: null });
    expect(done.structured.receipt_error).toEqual(expect.any(String));
    expect(existsSync(receipt)).toBe(false);
  });

  // Not ok since card GV69: until then an item the store failed to delete, and so not erased, answered ok.
  it("an erasure that leaves an item a store failure kept is not ok, and says to call again", async () => {
    const { call, workspace } = await served();
    const { adapter } = workspace.deps;
    const { delete: remove, deleteIf } = adapter;
    adapter.delete = async () => {
      throw new Error("the store is unavailable");
    };
    adapter.deleteIf = async () => {
      throw new Error("the store is unavailable");
    };
    const twice = async () => {
      const plan = await call("memory_erase", { person: "person:dana" });
      return call("memory_erase", { person: "person:dana", confirm: plan.structured.confirm });
    };
    const kept = await twice();
    Object.assign(adapter, { delete: remove, deleteIf });
    expect(kept.isError).toBe(true);
    expect(kept.structured).toMatchObject({ decision: "allow", erased: 0 });
    expect(kept.text).toContain("not finished: 1 item not erased");
    const done = await twice();
    expect(done.isError, done.text).toBe(false);
    expect(done.structured).toMatchObject({ erased: 1 });
  });

  // The review of card GV69: a store that lists nothing fails for every scope
  // of the log. The tool's answer is not ok, and names no one else's scope;
  // the people of those scopes see what they saw.
  it("an erasure whose store lists nothing is not ok, names no other's scope, and changes no other's timeline", async () => {
    const { call, workspace, db, root, home, project, log } = await served();
    const carol = ["--as", "person:carol", "--member", "person:carol"];
    const dave = ["--as", "person:dave", "--member", "person:dave", "--member", "team:secret"];
    for (const [who, scope] of [
      [carol, "person:carol"],
      [dave, "team:secret"],
    ] as const) {
      const w = await cli(
        [
          ...["write", "--root", root, "--owner", "dana", "--db", db, ...who],
          ...["--scope", scope, "--content", `A note of ${scope}`],
        ],
        { home, cwd: project },
      );
      expect(w.code, w.out + w.err).toBe(0);
    }
    const seen = async () =>
      Promise.all(
        [carol, dave].map(async (who) => {
          const e = await cli(["events", "--db", db, ...who], { home, cwd: project });
          expect(e.code, e.err).toBe(0);
          return e.out;
        }),
      );
    const before = await seen();
    const { adapter } = workspace.deps;
    const list = adapter.list;
    adapter.list = async (scope) => {
      const e = new Error(`EACCES: permission denied, scandir '/srv/engram/${scope}'`);
      throw Object.assign(e, { code: "EACCES" });
    };
    const plan = await call("memory_erase", { person: "person:dana" });
    const done = await call("memory_erase", {
      person: "person:dana",
      confirm: plan.structured.confirm,
    });
    adapter.list = list;
    expect(done.isError).toBe(true);
    expect(done.structured).toMatchObject({ decision: "allow", erased: 1 });
    expect(done.text).toContain("not finished: 4 scopes not swept");
    expect(done.text + JSON.stringify(done.structured)).not.toMatch(/carol|dave|secret/);
    expect(await seen()).toEqual(before);
    const denied = allEvents(log()).filter((e) => e.policy_id === "engram/write/store-failure");
    expect(denied).toHaveLength(1);
  });

  // Card GV50's review, its blocking finding: the plane's plan is bound into
  // the token, so a person-scope write between the plan and the confirm
  // refuses the confirm, nothing erased; the act sends the plan it showed.
  it("a delegated erasure's token binds the plane's plan: a write after the plan refuses the confirm, nothing erased", async () => {
    const { call, write, root, log } = await served();
    const md = () => readdirSync(root).filter((f) => f.endsWith(".md"));
    const plan = await call("memory_erase", { person: "person:dana" });
    expect(plan.structured.outcome).toBe("plan");
    expect(String(plan.structured.plan)).toMatch(
      /offboard person:dana: erase 1 item of person:dana/,
    );
    await write("nonce-9b11 a second note of dana's");
    expect(md()).toHaveLength(3);
    const stale = await call("memory_erase", {
      person: "person:dana",
      confirm: plan.structured.confirm,
    });
    expect(stale.isError, stale.text).toBe(true);
    expect(stale.text).toMatch(/changed since it was shown; nothing was done/);
    expect(md()).toHaveLength(3);
    expect(allEvents(log()).filter((e) => e.policy_id.startsWith("engram/offboard/"))).toEqual([]);
    // A fresh plan names what the act erases, and the begun event names that plan.
    const fresh = await call("memory_erase", { person: "person:dana" });
    const shown =
      /the plane's plan, which the act names under your person's delegated authority: (.+?; this cannot be undone)/.exec(
        String(fresh.structured.plan),
      )?.[1];
    expect(shown).toMatch(/erase 2 items of person:dana/);
    const done = await call("memory_erase", {
      person: "person:dana",
      confirm: fresh.structured.confirm,
    });
    expect(done.isError, done.text).toBe(false);
    expect(done.structured).toMatchObject({ decision: "allow", erased: 2 });
    const begun = allEvents(log()).find((e) =>
      e.reason.includes("offboarding of person:dana begun"),
    );
    expect(begun?.reason).toContain(shown as string);
  });

  // Card GV50's review: the most irreversible person act asks the person in
  // the client first, as every other person act does (card TW62).
  it("a delegated erasure asks the person where the client can: a decline erases nothing, an accept is recorded", async () => {
    const { asking, root, log } = await served();
    const md = () => readdirSync(root).filter((f) => f.endsWith(".md"));
    const twice = async (call: Awaited<ReturnType<typeof asking>>["call"]) => {
      const plan = await call("memory_erase", { person: "person:dana" });
      expect(plan.structured.outcome).toBe("plan");
      return call("memory_erase", { person: "person:dana", confirm: plan.structured.confirm });
    };
    const no = await asking("decline");
    const declined = await twice(no.call);
    expect(declined.isError, declined.text).toBe(false);
    expect(declined.structured.outcome).toBe("declined");
    expect(no.asked).toHaveLength(1);
    expect(no.asked[0]).toMatch(/erase person:dana/);
    expect(md()).toHaveLength(2);
    const yes = await asking("accept");
    const done = await twice(yes.call);
    expect(done.isError, done.text).toBe(false);
    expect(done.structured).toMatchObject({ decision: "allow", erased: 1 });
    expect(yes.asked).toHaveLength(1);
    const begun = allEvents(log()).find((e) =>
      e.reason.includes("offboarding of person:dana begun"),
    );
    expect(begun?.reason).toMatch(/asked/);
  });

  it("under --authority model the erasure is the plane's deny, with its next line, and nothing is erased", async () => {
    const { act, root } = await served(DANA, { authority: "model" });
    const r = await act("memory_erase", { person: "person:dana" });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/denied/);
    expect(r.text).toMatch(/next: the plane's decision is final/);
    expect(
      (await import("node:fs")).readdirSync(root).filter((f) => f.endsWith(".md")),
    ).toHaveLength(2);
  });

  it("under --authority model an operator's act is refused, naming the flag", async () => {
    const { call } = await served(DANA, { authority: "model" });
    const r = await call("engram_signing_key_create");
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/--authority model/);
  });

  it("a key revoke is two calls: the plan names the key, the token carries the act", async () => {
    const { call, act } = await served();
    const made = await call("engram_key_create", { source: "user" });
    const revoked = await act("engram_key_revoke", { id: made.structured.id as string });
    expect(revoked.plan).toContain(made.structured.key as string);
    expect(revoked.plan).toMatch(/cannot be undone/);
    expect(revoked.isError, revoked.text).toBe(false);
    const list = await call("engram_key_list");
    expect((list.structured.keys as { status: string }[]).map((k) => k.status)).toEqual([
      "revoked",
    ]);
  });

  it("refuses a path outside the allowed folders as invalid arguments, with a valid example", async () => {
    const { call } = await served();
    const r = await call("engram_log_verify", { db: join(await tempDir(), "x.db") });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/lies outside the project/);
    expect(r.text).toMatch(/next: fix the arguments as the schema says/);
  });

  // Card TW21: an agent's stage is its own content (card TW1), and scan writes nothing.
  it("memory_ingest stages the person's prompts as the agent's content, model, which no grant can share", async () => {
    const s = await served();
    cpSync(join(REPO, "fixtures/ingest/sessions/pi"), join(s.project, "sessions"), {
      recursive: true,
    });
    const scan = await s.call("engram_ingest_scan", { paths: ["sessions"] });
    expect(scan.isError, scan.text).toBe(false);
    expect(scan.text).toContain("nothing written");
    expect((scan.structured.sources as { own: number }[])[0]?.own).toBe(2);
    const staged = await s.call("memory_ingest", { paths: ["sessions"], allow_outside: true });
    expect(staged.isError, staged.text).toBe(false);
    expect(staged.text).toMatch(/2 staged as candidates by import:person:dana/);
    expect(staged.text).toMatch(/your own content \(source model\), which cannot be granted/);
    const kinds = (staged.structured.decisions as { kind: string }[]).map((d) => d.kind);
    expect(kinds).toEqual(["model", "model"]);
    // An agent's rows are never cached as the person's (the review of card TW21, finding 1).
    expect(existsSync(join(s.home, ".engram", "ingest"))).toBe(false);
    // Outside the harnesses' folders, a stage without allow_outside stages nothing.
    const outside = await s.call("memory_ingest", { paths: ["sessions"] });
    expect(outside.isError).toBe(true);
    expect(outside.structured.skipped).toMatchObject({ outside: 2 });
    // The cache's folder is one no tool path may name.
    const named = await s.call("engram_ingest_scan", {
      paths: [join(s.home, ".engram", "ingest")],
    });
    expect(named.isError).toBe(true);
    expect(named.text).toMatch(/the ingest source cache/);
  });

  // Card TW22's review fix pass, the lead's MCP rule: the agent stages the
  // person's mail through memory_ingest with `me`, her words as its own
  // content (model), third parties made pseudonyms; with include_received it
  // first gets a plan and a confirm token, and then the gate denies the
  // external row as every shipped policy but medium-trust does.
  it("memory_ingest stages the person's mail with me, and received words only after a confirm token, then denied", async () => {
    const s = await served();
    mkdirSync(join(s.project, "mail"));
    for (const f of ["thread.mbox", "note.eml"])
      cpSync(join(REPO, "fixtures/ingest/mail", f), join(s.project, "mail", f));
    const mine = await s.call("memory_ingest", { paths: ["mail"], me: ["dana@example.org"] });
    expect(mine.isError, mine.text).toBe(false);
    expect(mine.text).toMatch(/3 staged as candidates by import:person:dana/);
    expect((mine.structured.third_party as { in_grantable: number }).in_grantable).toBe(0);
    const contents = JSON.stringify(mine.structured);
    expect(contents).not.toContain("lee.park@example.com");
    const args = { paths: ["mail"], me: ["dana@example.org"], include_received: true };
    const plan = await s.call("memory_ingest", args);
    expect(plan.structured.outcome).toBe("plan");
    expect(String(plan.structured.plan)).toMatch(/their consent, which Engram cannot check/);
    const done = await s.call("memory_ingest", { ...args, confirm: plan.structured.confirm });
    expect(done.isError).toBe(true);
    expect(done.structured.external_denied).toBe(1);
    expect(done.text).toMatch(
      /1 rows of others' words \(kind external\) denied by the gate: the policy preset\.medium admits no external row in a person scope/,
    );
  });

  // The review fix pass of card TW23, finding 3: the tool takes a
  // repository's history and a saved review file too, each path checked as
  // `paths` is, and an agent's rows from them are its own content, `model`.
  it.skipIf(NO_GIT !== "")(
    "memory_ingest stages a repository's history and review comments as the agent's content, model, never import",
    async () => {
      const s = await served();
      const repo = join(s.project, "repo");
      mkdirSync(join(repo, "src", "policy"), { recursive: true });
      const git = (args: string[], env: Record<string, string> = {}) => {
        const run = spawnSync("git", args, {
          cwd: repo,
          encoding: "utf8",
          env: { ...process.env, GIT_CONFIG_NOSYSTEM: "1", ...env },
        });
        expect(run.status, run.stderr).toBe(0);
      };
      git(["init", "-q", "-b", "main"]);
      git(["config", "user.name", "Dana"]);
      git(["config", "user.email", "dana@example.org"]);
      git(["config", "commit.gpgsign", "false"]);
      for (const n of [1, 2, 3]) {
        writeFileSync(join(repo, "src", "policy", `p${n}.ts`), `export const p = ${n};\n`);
        git(["add", "."]);
        git(["commit", "-q", "-m", `Tighten the policy check, step ${n}`], {
          GIT_AUTHOR_DATE: `2026-02-0${n}T09:00:00Z`,
          GIT_COMMITTER_DATE: `2026-02-0${n}T09:00:00Z`,
        });
      }
      const history = await s.call("memory_ingest", { git: "repo", emails: ["dana@example.org"] });
      expect(history.isError, history.text).toBe(false);
      const kinds = (history.structured.decisions as { kind: string }[]).map((d) => d.kind);
      // Three messages and one count, each the agent's own content.
      expect(kinds).toEqual(["model", "model", "model", "model"]);
      expect(history.text).toMatch(/your own content \(source model\), which cannot be granted/);
      // The repository's own user.email names the person when no address is given.
      const again = await s.call("memory_ingest", { git: "repo", dry_run: true });
      expect(again.isError, again.text).toBe(false);
      expect(again.structured.staged).toBe(4);

      cpSync(join(REPO, "fixtures/ingest/reviews/pr-comments.json"), join(s.project, "pr.json"));
      const reviews = await s.call("memory_ingest", {
        reviews: "pr.json",
        logins: ["dana-dev"],
        include_others: true,
      });
      const decided = reviews.structured.decisions as { kind: string }[];
      expect(decided.map((d) => d.kind).sort()).toEqual(["external", "model", "model"]);
      expect(decided.map((d) => d.kind)).not.toContain("import");
      // An agent's rows are never cached as the person's.
      expect(existsSync(join(s.home, ".engram", "ingest"))).toBe(false);

      // A repository or review file outside the allowed folders is refused, as a path is.
      const outside = await s.call("memory_ingest", { git: await tempDir() });
      expect(outside.isError).toBe(true);
      expect(outside.text).toMatch(/lies outside the project/);
      const file = join(await tempDir(), "pr.json");
      const away = await s.call("memory_ingest", { reviews: file, logins: ["dana-dev"] });
      expect(away.isError).toBe(true);
      expect(away.text).toMatch(/lies outside the project/);
      // Reviews without a login, and no source at all, are refused.
      expect((await s.call("memory_ingest", { reviews: "pr.json" })).text).toMatch(/logins/);
      expect((await s.call("memory_ingest", {})).isError).toBe(true);
    },
  );

  it("answers arguments that fail the schema with the tool's minimal valid call", async () => {
    const { call } = await served();
    const r = await call("engram_hook_install", { harness: "vim" });
    expect(r.isError).toBe(true);
    expect(r.text).toContain('{"harness":"claude-code"}');
  });
});

describe("the operator key rotation through the MCP client", () => {
  it("rotates after its plan, the event attested as the delegate's", async () => {
    const home = await tempDir();
    const project = await tempDir();
    const db = join(home, ".engram", "engram.db");
    const root = join(project, "mem");
    mkdirSync(root, { recursive: true });
    const old = join(home, ".engram-keys", "old.key");
    expect((await cli(["operator-key", "create", "--out", old], { home })).code).toBe(0);
    const policy = join(project, "shred.json");
    const { loadPreset } = await import("@engram/core");
    writeFileSync(policy, JSON.stringify({ ...loadPreset("medium"), erasure: { mode: "shred" } }));
    const env = { ENGRAM_OPERATOR_KEY: old };
    const w = await cli(
      [
        "write",
        "--root",
        root,
        "--owner",
        "dana",
        "--db",
        db,
        "--policy",
        policy,
        "--content",
        "x",
      ],
      { home, cwd: project, env },
    );
    expect(w.code, w.err).toBe(0);
    const io: Io = {
      out: () => undefined,
      err: () => undefined,
      cwd: project,
      home,
      now: () => NOW,
      newId: () => `01950000-0000-7000-8000-${String(++ids).padStart(12, "0")}`,
      env,
      nodeVersion: process.versions.node,
      repo: undefined,
    };
    const flags = { db, root, owner: "dana", policy };
    const conn = connect(
      io,
      flags,
      () => ({ ...flags, requireStore: false }),
      (ws) => ws.open(),
    );
    open.push(conn);
    const { act } = await agentClient(
      { client: conn.client, newId: io.newId } as AgentWorkspace,
      DANA,
      { extraTools: mcpExtraTools({ io, flags, allowPaths: [] }) },
    );
    const r = await act("engram_operator_key_rotate");
    expect(r.plan).toMatch(/rewrap every data key and digest key/);
    expect(r.isError, r.text).toBe(false);
    const log = openSqlite(db);
    try {
      const rotation = allEvents(log).find((e) => e.policy_id === "engram/keys/rotate-operator");
      expect(rotation).toBeDefined();
      expect(attestations(log).find((a) => a.event_id === rotation?.id)).toMatchObject({
        method: "delegated",
        actor: "person:dana",
      });
    } finally {
      log.close();
    }
  });
});

describe("over --server", () => {
  it("an erasure through a served workspace under the waiver is refused there, its actor self-asserted (card GV50, item 4)", async () => {
    const home = await tempDir();
    const project = await tempDir();
    const db = join(home, ".engram", "engram.db");
    const root = join(project, "mem");
    mkdirSync(join(home, ".engram"), { recursive: true });
    mkdirSync(root);
    const w = await cli(
      ["write", "--root", root, "--owner", "dana", "--db", db, "--content", "x"],
      { home, cwd: project },
    );
    expect(w.code, w.err).toBe(0);
    let n = 0;
    const workspace = openWorkspace({
      root,
      owner: "dana",
      db,
      requireStore: true,
      cwd: project,
      home,
      env: {},
      newId: () => `01950000-0000-7000-8000-${String(900_000 + ++n).padStart(12, "0")}`,
    });
    workspace.open();
    const server = await listen(workspace, {
      port: 0,
      now: () => NOW,
      auth: { insecureLoopback: true },
    });
    try {
      const io: Io = {
        out: () => undefined,
        err: () => undefined,
        cwd: project,
        home,
        now: () => NOW,
        newId: () => `01950000-0000-7000-8000-${String(++ids).padStart(12, "0")}`,
        env: {},
        nodeVersion: process.versions.node,
        repo: undefined,
      };
      const client = createEngramClient({ baseUrl: server.url });
      const { act } = await agentClient({ client, newId: io.newId } as AgentWorkspace, DANA, {
        extraTools: mcpExtraTools({ io, flags: { server: server.url }, allowPaths: [] }),
      });
      const r = await act("memory_erase", { person: "person:dana" });
      expect(r.plan).toMatch(/source user/);
      // Card GV50, item 4: POST /erase is taken only from a verified actor;
      // under the waiver the server refuses it 403 before the plane is called.
      expect(r.isError).toBe(true);
      expect(r.text).toContain("--insecure-loopback");
      const erased = allEvents(workspace.deps.db).filter((e) =>
        e.policy_id.startsWith("engram/offboard/"),
      );
      expect(erased).toEqual([]);
      // A local tool over --server needs a log on this machine named: the log is the server's.
      const local = await act("engram_log_verify");
      expect(local.isError).toBe(true);
      expect(local.text).toContain(`the log is the server's at ${server.url}`);
    } finally {
      await server.close();
      workspace.close();
    }
  });
});

describe("engram_install (card E8.19's installer, pinned to the session)", () => {
  /** The engram entry the project's .mcp.json holds: its command's words. */
  const entryOf = (project: string) => {
    const json = JSON.parse(readFileSync(join(project, ".mcp.json"), "utf8")) as {
      mcpServers: { engram: { command: string; args: string[] } };
    };
    return json.mcpServers.engram.args;
  };

  it("print writes nothing and takes no token; its entry is this session's own launch", async () => {
    const { call, project, db } = await served();
    const r = await call("engram_install", { harness: "claude-code", print: true });
    expect(r.isError, r.text).toBe(false);
    expect(r.structured.printed).toBe(true);
    expect(existsSync(join(project, ".mcp.json"))).toBe(false);
    const snippet = String(r.structured.snippet);
    for (const word of ["--as", "person:dana", "--member", "team:x", "--level", "person"])
      expect(snippet).toContain(word);
    expect(snippet).toContain(JSON.stringify(db).slice(1, -1));
    expect(r.structured.actors).toMatchObject({
      principal: "person:dana",
      authority: "delegated",
    });
  });

  it("a write is two calls: the plan lists every file, then the entry launches this session's actor", async () => {
    const { call, project } = await served();
    const first = await call("engram_install", { harness: "claude-code" });
    expect(first.structured.outcome).toBe("plan");
    const plan = String(first.structured.plan);
    expect(plan).toContain(`create ${join(project, ".mcp.json")} (server entry)`);
    expect(plan).toMatch(/SKILL\.md \(skill\)/);
    expect(existsSync(join(project, ".mcp.json"))).toBe(false);
    const done = await call("engram_install", {
      harness: "claude-code",
      confirm: first.structured.confirm,
    });
    expect(done.isError, done.text).toBe(false);
    const args = entryOf(project);
    const at = (flag: string) => args[args.indexOf(flag) + 1];
    expect(at("--as")).toBe("person:dana");
    expect(at("--level")).toBe("person");
    expect(args.filter((_, i) => args[i - 1] === "--member")).toEqual(["person:dana", "team:x"]);
    expect(args).not.toContain("--authority");
    // Every file the plan named was written.
    for (const file of plan.match(/create (\S+) \(/g) ?? [])
      expect(existsSync(file.slice("create ".length, -2)), file).toBe(true);
  });

  it("N1: a user install names the session's --allow-path folder absolute, not relative to each project", async () => {
    const { call, project } = await served(DANA, {}, {}, ["extra"]);
    const r = await call("engram_install", { harness: "claude-code", user: true, print: true });
    expect(r.isError, r.text).toBe(false);
    const entry = JSON.parse(String(r.structured.snippet)) as {
      mcpServers: { engram: { args: string[] } };
    };
    const args = entry.mcpServers.engram.args;
    expect(args[args.indexOf("--allow-path") + 1]).toBe(join(project, "extra"));
  });

  it("N5: the plan names each backup it will write, and a skill file it takes out is remove", async () => {
    const { call, act, project } = await served();
    writeFileSync(join(project, ".mcp.json"), '{ "mcpServers": { "other": { "command": "x" } } }');
    const first = await act("engram_install", { harness: "claude-code" });
    expect(first.isError, first.text).toBe(false);
    // A file the earlier install wrote and the skill no longer has, changed since by hand.
    const skill = join(project, ".claude", "skills", "engram");
    const manifestFile = join(skill, ".engram-skill.json");
    const manifest = JSON.parse(readFileSync(manifestFile, "utf8")) as {
      files: Record<string, string>;
    };
    manifest.files["references/old.md"] = `sha256:${"0".repeat(64)}`;
    writeFileSync(manifestFile, JSON.stringify(manifest));
    writeFileSync(join(skill, "references", "old.md"), "an old reference, edited by hand\n");
    writeFileSync(join(project, ".mcp.json"), '{ "mcpServers": { "other": { "command": "y" } } }');
    const plan = String((await call("engram_install", { harness: "claude-code" })).structured.plan);
    const old = join(skill, "references", "old.md");
    expect(plan).toMatch(
      new RegExp(
        `remove ${literal(old)} \\(skill\\), backed up first to ${literal(old)}\\.engram-backup-[0-9a-f]+`,
      ),
    );
    expect(plan).toMatch(
      new RegExp(
        `update ${literal(join(project, ".mcp.json"))} \\(server entry\\), backed up first to ${literal(join(project, ".mcp.json"))}\\.engram-backup-[0-9a-f]+`,
      ),
    );
  });

  it("refuses an argument that names another actor, authority, profile or workspace (E8.19's finding)", async () => {
    const { call, project } = await served();
    for (const [flag, value] of [
      ["as", "person:ceo"],
      ["member", "org"],
      ["level", "org"],
      ["authority", "model"],
      ["tools", "c7"],
      ["db", "other.db"],
      ["server", "http://127.0.0.1:9"],
      ["project", "elsewhere"],
    ] as const) {
      const r = await call("engram_install", {
        harness: "claude-code",
        print: true,
        [flag]: value,
      });
      expect(r.isError, flag).toBe(true);
      expect(r.text, flag).toMatch(/invalid arguments/);
    }
    expect(existsSync(join(project, ".mcp.json"))).toBe(false);
  });

  it("under --authority model the entry keeps model authority, and writing is refused as an operator's act", async () => {
    const { call, project } = await served(DANA, { authority: "model" });
    const printed = await call("engram_install", { harness: "claude-code", print: true });
    expect(printed.isError, printed.text).toBe(false);
    expect(String(printed.structured.snippet)).toContain('"--authority",\n');
    expect(printed.structured.actors).toMatchObject({ authority: "model" });
    const r = await call("engram_install", { harness: "claude-code" });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/--authority model/);
    expect(existsSync(join(project, ".mcp.json"))).toBe(false);
  });
});

describe("the leak probe", () => {
  it("no CLI tool run as a non-member carries dana's canaries or her items' ids", async () => {
    const s = await served(MALLORY);
    const daneIds = allEvents(s.log())
      .map((e) => e.item_id)
      .filter((i): i is string => i !== null);
    expect(daneIds.length).toBeGreaterThan(0);
    const key = await s.call("engram_signing_key_create");
    const priv = key.structured.private_key_file as string;
    const pub = key.structured.public_key_file as string;
    writeFileSync(join(s.project, "claude.txt"), "- mallory's own note\n");
    cpSync(join(REPO, "fixtures/ingest/sessions/pi"), join(s.project, "sessions"), {
      recursive: true,
    });
    const calls: [string, Record<string, unknown>][] = [
      ["engram_doctor", {}],
      ["engram_discover", {}],
      ["engram_key_create", { source: "model" }],
      ["engram_key_list", {}],
      ["engram_operator_key_create", {}],
      ["engram_log_verify", {}],
      ["engram_log_checkpoint", { key: priv, out: "cp.json" }],
      // Card GV19: the rebuild answers its snapshot and counts, never an item.
      ["engram_log_rebuild", {}],
      [
        "engram_audit_export",
        { from: "2026-01-01T00:00:00.000Z", to: "2027-01-01T00:00:00.000Z", key: priv },
      ],
      ["engram_audit_ropa", { counts: true }],
      ["engram_hook_install", { harness: "codex" }],
      ["engram_install", { harness: "generic", print: true }],
      ["memory_import", { claude: "claude.txt" }],
      ["engram_ingest_scan", { paths: ["sessions"] }],
      ["memory_ingest", { paths: ["sessions"], allow_outside: true }],
      ["memory_export_subject", {}],
      ["memory_erase", { person: "person:dana" }],
    ];
    const seen = new Set<string>();
    for (const [name, args] of calls) {
      const r = await s.act(name, args);
      seen.add(name);
      // Each ran: only the erasure of dana's scope is the plane's deny to mallory.
      expect(r.isError, `${name}: ${r.text}`).toBe(name === "memory_erase");
      const text = `${r.text}\n${JSON.stringify(r.structured)}`;
      for (const c of CANARIES) expect(text, name).not.toContain(c.split(" ")[0]);
      for (const id of daneIds) {
        expect(text, name).not.toContain(id);
        expect(text, name).not.toContain(id.replaceAll("-", ""));
      }
    }
    // The review's probes p2 and p3 (finding E8.20-1): an import of a store
    // file, the log, a secret's file or a key file is refused, and reads nothing.
    const secret = await s.call("engram_key_create", { source: "model" });
    for (const target of [
      join(s.root, readdirSync(s.root).find((f) => f.endsWith(".md")) as string),
      s.db,
      secret.structured.secret_file as string,
      priv,
    ]) {
      const r = await s.call("memory_import", { file: target });
      expect(r.isError, target).toBe(true);
      expect(r.text, target).toMatch(/which this argument may not name/);
      const c = await s.call("memory_import", { claude: target });
      expect(c.isError, target).toBe(true);
    }
    // The audit report, verified, as the whole log's: still counts only.
    const report = (await s.call("engram_audit_export", {
      from: "2026-01-01T00:00:00.000Z",
      to: "2027-01-01T00:00:00.000Z",
      key: priv,
      viewer: "whole_log",
      out: "whole-log.json",
    })) as { structured: Record<string, unknown>; text: string; isError: boolean };
    expect(report.isError, report.text).toBe(false);
    for (const c of CANARIES) expect(report.text).not.toContain(c.split(" ")[0]);
    const verified = await s.call("engram_audit_verify", {
      report: report.structured.path as string,
      key: pub,
      viewer: "whole_log",
    });
    expect(verified.structured.verdict).toBe("OK");
    // The tools no probe above ran need a key, a receipt or a plan of their own; each is covered
    // in packages/cli/test/tools.test.ts and above, and reads no item.
    const rest = CLI_NAMES.filter((n) => !seen.has(n)).sort();
    expect(rest).toEqual([
      "engram_audit_verify",
      // Card GV36: it needs a running gateway; packages/cli/test/gateway.test.ts runs it over one.
      "engram_gateway_probe",
      "engram_key_revoke",
      "engram_log_rollup",
      "engram_log_seal",
      "engram_operator_key_rotate",
      "engram_signing_key_create",
      "engram_verify_receipt",
    ]);
  });
});

// Card TW22's review fix pass: the skill's examples of the CLI's tools (a
// loop marked `<!-- engram-call cli: [...] -->`) run here, on the CLI's
// served MCP, with the named repository files copied into the project;
// packages/mcp's skill-examples test runs every other loop.
describe("the skill's examples of the CLI's tools", () => {
  const loops = skillLoops().filter((l) => l.cli !== undefined);
  it("has at least one", () => expect(loops.length).toBeGreaterThan(0));
  for (const loop of loops)
    it(`runs ${loop.file}, ${loop.name}`, async () => {
      const env: Record<string, string> = {};
      const s = await served(DANA, {}, env);
      for (const f of loop.cli ?? []) cpSync(join(REPO, f), join(s.project, basename(f)));
      if (loop.gateway === true) {
        const up = await fakeUpstream({ say: ["Hello."] });
        const gateway = await listenGateway(s.workspace, {
          auth: { insecureLoopback: true },
          asker: DANA,
          mode: "annotate",
          upstream: { url: up.url },
          port: 0,
          deadline_ms: 60_000,
          admission: false,
          now: () => NOW,
        });
        open.push({ close: () => void gateway.close() });
        env.ENGRAM_GATEWAY_URL = gateway.url;
      }
      const saved: Record<string, unknown> = {};
      for (const c of loop.calls) {
        const args = JSON.parse(fill(c.args, saved)) as Record<string, unknown>;
        const r = await s.call(c.tool, args);
        const where = `${c.file}:${c.line} ${c.tool} ${JSON.stringify(args)}\n${r.text}`;
        const readOnly =
          CLI_TOOLS.find((t) => t.name === c.tool)?.annotations.readOnlyHint === true ||
          AGENT_TOOLS.find((t) => t.name === c.tool)?.annotations?.readOnlyHint === true;
        expect(classify(r, readOnly), where).toBe(c.expect);
        for (const v of c.save) {
          const value = at(r.structured, v.path);
          expect(value, `${where}\nsave ${v.name}=${v.path}`).toBeDefined();
          saved[v.name] = value;
        }
      }
    });
});
