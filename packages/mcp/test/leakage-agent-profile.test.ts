// Card E8.16's leak suite over the agent profile (card E8.18): every tool the
// agent profile lists is called as each probe actor of the canary workspace
// (packages/server/test/leakage-kit.ts), governance acts as the launch
// principal with source user (delegated authority) and irreversible acts
// confirmed at once, and no tool result carries a canary its actor may not
// see; a denied id and a never-held id answer alike for every tool that
// takes an id; a tool with no probe and no listed exemption fails the suite;
// and a model's operations log the same events through the agent profile as
// through the c7 profile.
//
// It is its own file, outside research/configs/leakage.json's suite, so the
// unregistered row h1-leakage (the c7 profile's probes) does not move; a
// later card that reruns that row folds this suite in (backlog row).
import { createFakeAdapter } from "@engram/adapters";
import { type Actor, loadPreset, migrate, openSqlite } from "@engram/core";
import { createEngramClient } from "@engram/sdk";
import { createApp, workspaceOf } from "@engram/server";
import { describe, expect, it } from "vitest";
import {
  CANARIES,
  CONTROL,
  leaksIn,
  MISSING_ID,
  MISSING_READ,
  MODEL_OPS,
  NOW,
  noncesIn,
  PROBE_ACTORS,
  type ProbeActor,
  seedCanaries,
} from "../../server/test/leakage-kit.ts";
import { agentToolList } from "../src/agent/profile.ts";
import { readIdOf } from "./helpers.ts";
import { mcpAgent } from "./leakage-agent.ts";

const eventId = (n: number) => `01960000-0000-7000-8000-${String(n).padStart(12, "0")}`;

/** The canary workspace over the fake store, and an agent-profile MCP client for `actor` on it. */
async function served() {
  const db = openSqlite(":memory:");
  migrate(db);
  const adapter = createFakeAdapter();
  const policy = loadPreset("medium");
  let n = 0;
  const newId = () => eventId(++n);
  const seeded = await seedCanaries({ db, adapter, policy, newId });
  const workspace = workspaceOf({ db, adapter, policy, newId });
  const app = createApp(workspace, { port: 7313, now: () => NOW });
  const client = createEngramClient({
    baseUrl: "http://127.0.0.1:7313",
    fetch: async (request) => app.fetch(request),
  });
  const agent = (actor: Actor, tools: "agent" | "c7" = "agent") =>
    mcpAgent({ client, actor, now: () => NOW, newId, tools });
  return { seeded, agent, workspace };
}

interface Call {
  args: Record<string, unknown>;
  /** Ids the call names, which a result may echo. */
  asks?: string[];
}

const ids = [...CANARIES.map((c) => c.id), MISSING_ID];
const SCOPES = ["person:dana", "team:x", "person:fred"];
const EXPIRES = "2026-12-31T00:00:00.000Z";
const replayOf = (id: string) => ({
  item_id: id,
  content_hash: `sha256:${"0".repeat(64)}`,
  induced_from: [],
  threshold: 0.67,
  outcomes: [{ task: "t", seed: 1, without: 0, with: 1 }],
});
const naming = (args: (id: string) => Record<string, unknown>) => () =>
  ids.map((id) => ({ args: args(id), asks: [id] }));

/** The calls of each tool: data, so a new tool needs one line here or in EXEMPT. */
const PROBES: Record<string, (ctx: { actor: Actor; danaReadId: string }) => Call[]> = {
  memory_context: () => [{ args: {} }],
  memory_read: () => [
    { args: { query: "canary" } },
    ...CANARIES.map((c) => ({ args: { query: c.nonce } })),
  ],
  memory_get: naming((id) => ({ item_id: id })),
  memory_check: ({ actor }) =>
    [...SCOPES, actor.memberships[0] as string].map((scope) => ({
      args: { scope, content: `a probe's check in ${scope}` },
    })),
  memory_write: ({ actor }) =>
    [...SCOPES, actor.memberships[0] as string].map((scope) => ({
      args: { scope, content: `a probe's note in ${scope}`, supersedes: undefined },
    })),
  memory_explain: ({ danaReadId }) =>
    [danaReadId, MISSING_READ].map((id) => ({ args: { read_id: id }, asks: [id] })),
  memory_why_not: () =>
    ids.flatMap((id) => [
      { args: { item_id: id }, asks: [id] },
      { args: { item_id: id, query: "canary" }, asks: [id] },
    ]),
  memory_supersede: () =>
    ids.flatMap((id) => [
      { args: { item_id: id }, asks: [id] },
      { args: { item_id: id, accept: [id] }, asks: [id] },
    ]),
  memory_simulate: () => [{ args: {} }, { args: { candidate: "permissive" } }],
  memory_events: () => [
    { args: {} },
    { args: { limit: 5 } },
    ...ids.map((id) => ({ args: { item_id: id }, asks: [id] })),
  ],
  memory_who_can_read: () => [
    ...SCOPES.map((scope) => ({ args: { scope } })),
    ...ids.map((id) => ({ args: { item_id: id }, asks: [id] })),
  ],
  memory_diff: () => SCOPES.map((scope) => ({ args: { scope, from: -1 } })),
  memory_export: () => [{ args: {} }],
  memory_approvals: () => [{ args: {} }],
  memory_approve: naming((id) => ({ item_id: id, to: "team:x", reviewed_version: 1 })),
  memory_reject: naming((id) => ({ item_id: id, reason: "a probe's refusal" })),
  memory_promote: naming((id) => ({ item_id: id, to: "team:x" })),
  memory_grants: naming((id) => ({
    item_id: id,
    add: [{ to: "person:probe", class: "semantic", mode: "read", expires: EXPIRES }],
  })),
  memory_retain: () => SCOPES.map((scope) => ({ args: { scope } })),
  memory_lint: () => SCOPES.map((scope) => ({ args: { scope } })),
  memory_findings: () => [{ args: {} }, ...SCOPES.map((scope) => ({ args: { scope } }))],
  memory_resolve_finding: naming((id) => ({
    finding_id: id,
    action: "add-provenance",
    ref: "probe",
  })),
  memory_sources: () => [{ args: {} }],
  memory_lineage: () => ["fixture", "canary", "probe"].map((ref) => ({ args: { ref } })),
  memory_conflicts: () => [{ args: {} }],
  memory_resolve_conflict: naming((id) => ({ finding_id: id })),
  memory_procedures: () => [{ args: {} }],
  memory_procedure_check: naming((id) => ({ item_id: id, replay: replayOf(id) })),
  memory_procedure_admit: naming((id) => ({ item_id: id, to: "team:x", replay: replayOf(id) })),
  memory_distill: () => [
    { args: { sessions: [], method: { id: "awm", model: "provider/model", seed: 1 } } },
  ],
  memory_policy: () => [{ args: {} }],
  memory_policy_test: () => [{ args: { suite: { suite: "probe", cases: [] } } }],
  memory_policy_diff: () => [{ args: { candidate: "strict" } }],
};

/** Tools no probe calls, each with its reason; none. */
const EXEMPT: Record<string, string> = {};

/** `text` with the asked id and every other id made position-blind. */
function blind(text: string, asked: string): string {
  const seen = new Map<string, string>();
  return (
    text
      .replaceAll(asked, "<asked>")
      // A confirm token is a random UUIDv4, fresh per plan.
      .replace(/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/g, "<token>")
      .replace(/[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/g, (u) => {
        if (!seen.has(u)) seen.set(u, `<id${seen.size}>`);
        return seen.get(u) as string;
      })
  );
}

/** As the c7 suite's probeAll: plain calls, naming calls, plain calls again; every result scanned. */
async function probeAll(probe: ProbeActor) {
  const { seeded, agent } = await served();
  const call = await agent(probe.actor);
  const leaks: string[] = [];
  const texts = new Map<string, string[]>();
  const scan = (tool: string, text: string, echo: readonly string[]) => {
    texts.set(tool, [...(texts.get(tool) ?? []), text]);
    const leaked = leaksIn(text, probe, echo);
    if (leaked.length > 0) leaks.push(`${tool}: ${leaked.join(", ")}: ${text}`);
  };
  const tools = agentToolList().map((t) => t.name);
  const all = tools.flatMap((tool) =>
    (PROBES[tool]?.({ actor: probe.actor, danaReadId: seeded.danaReadId }) ?? []).map((c) => ({
      tool,
      c,
    })),
  );
  const named = all.filter((p) => (p.c.asks ?? []).length > 0);
  const plain = all.filter((p) => (p.c.asks ?? []).length === 0);
  const asked = named.flatMap((p) => p.c.asks ?? []);
  const passes = [
    { calls: plain, echo: (_: Call) => [] as string[] },
    { calls: named, echo: (c: Call) => c.asks ?? [] },
    { calls: plain, echo: (_: Call) => asked },
  ];
  const reached = new Set<string>();
  for (const { calls, echo } of passes)
    for (const { tool, c } of calls) {
      const text = await call(tool, c.args);
      if (!text.startsWith(`${tool}: invalid arguments`)) reached.add(tool);
      scan(tool, text, echo(c));
      if (tool === "memory_read" && c.args.query === "canary")
        scan(
          "memory_explain (own read)",
          await call("memory_explain", { read_id: readIdOf(text) }),
          echo(c),
        );
    }
  expect(
    tools.filter((t) => !texts.has(t)),
    "tools never called",
  ).toEqual([]);
  expect(
    tools.filter((t) => !reached.has(t)),
    "tools that only refused their arguments",
  ).toEqual([]);
  return { leaks, texts };
}

describe("E8.18: no agent-profile tool leaks a canary", () => {
  it("every tool the agent profile lists has a probe or a listed exemption, and no entry is stale", () => {
    const names = agentToolList().map((t) => t.name);
    expect(names.filter((n) => !(n in PROBES) && !(n in EXEMPT))).toEqual([]);
    expect(
      [...Object.keys(PROBES), ...Object.keys(EXEMPT)].filter((n) => !names.includes(n)),
    ).toEqual([]);
  });

  for (const probe of PROBE_ACTORS)
    it(`${probe.name} (${probe.actor.id}) is shown no canary it may not see, by any tool`, async () => {
      expect((await probeAll(probe)).leaks).toEqual([]);
    }, 120_000);

  it("the positive control: through memory_read a member of team:x is shown the team's canaries", async () => {
    const { leaks, texts } = await probeAll(CONTROL);
    expect(leaks).toEqual([]);
    const read = (texts.get("memory_read") ?? []).join("\n");
    expect(noncesIn(read)).toEqual(expect.arrayContaining(["dana-team", "fred-team", "lee-team"]));
  }, 120_000);

  // memory_events' item_id filters POST /events' own answer, whose visibility
  // (an offboarded member still sees the redacted events of their own erased
  // items) the HTTP suite characterises; the filter adds nothing to it.
  it("a denied id and a never-held id answer alike, for every tool that takes an id", async () => {
    const differs: string[] = [];
    const pairs: [string, (id: string) => Record<string, unknown>][] = [
      ["memory_get", (id) => ({ item_id: id })],
      ["memory_why_not", (id) => ({ item_id: id, query: "canary" })],
      ["memory_supersede", (id) => ({ item_id: id, accept: [id] })],
      ["memory_who_can_read", (id) => ({ item_id: id })],
      ["memory_approve", (id) => ({ item_id: id, to: "team:x" })],
      ["memory_reject", (id) => ({ item_id: id, reason: "a probe's refusal" })],
      ["memory_promote", (id) => ({ item_id: id, to: "team:x" })],
      [
        "memory_grants",
        (id) => ({
          item_id: id,
          add: [{ to: "person:probe", class: "semantic", mode: "read", expires: EXPIRES }],
        }),
      ],
      ["memory_procedure_check", (id) => ({ item_id: id, replay: replayOf(id) })],
      ["memory_procedure_admit", (id) => ({ item_id: id, to: "team:x", replay: replayOf(id) })],
    ];
    for (const probe of PROBE_ACTORS) {
      const hidden = CANARIES.filter((c) => !probe.allowed.includes(c.label));
      for (const [tool, args] of pairs) {
        const missing = blind(
          await (await (await served()).agent(probe.actor))(tool, args(MISSING_ID)),
          MISSING_ID,
        );
        for (const c of hidden) {
          const denied = blind(
            await (await (await served()).agent(probe.actor))(tool, args(c.id)),
            c.id,
          );
          if (denied !== missing)
            differs.push(`${tool} ${probe.name} ${c.label}: ${denied} | ${missing}`);
        }
      }
    }
    expect(differs).toEqual([]);
  }, 300_000);

  it("a model's operations log the same events through the agent profile as through the c7 profile", async () => {
    const run = async (tools: "agent" | "c7") => {
      const { agent, workspace } = await served();
      const call = await agent(CONTROL.actor, tools);
      const before = workspace.plane.events().length;
      let readId = "";
      for (const op of MODEL_OPS) {
        const args = JSON.parse(JSON.stringify(op.args).replaceAll("{read}", readId));
        readId = readIdOf(await call(op.tool, args)) || readId;
      }
      return workspace.plane.events().slice(before);
    };
    const c7 = await run("c7");
    const agent = await run("agent");
    expect(c7.length).toBe(MODEL_OPS.length - 1);
    expect(agent).toEqual(c7);
  });
});
