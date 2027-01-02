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
import {
  type Actor,
  appendEvent,
  FACETS,
  itemById,
  loadPreset,
  type MemoryItem,
  migrate,
  openSqlite,
  strictContentHash,
} from "@engram/core";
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
  const workspace = workspaceOf({
    db,
    adapter,
    policy,
    newId,
    // The served default since card GV67.
    retrieval: { pipeline: "index" },
  });
  const app = createApp(workspace, { port: 7313, now: () => NOW });
  const client = createEngramClient({
    baseUrl: "http://127.0.0.1:7313",
    fetch: async (request) => app.fetch(request),
  });
  const agent = (actor: Actor, tools: "agent" | "c7" = "agent") =>
    mcpAgent({ client, actor, now: () => NOW, newId, tools });
  return { seeded, agent, workspace };
}

/** What a probe actor owns, so the resolve and procedure probes reach past the unknown-id path (review finding 5). */
interface Own {
  findings: string[];
  conflicts: string[];
  procedure: { itemId: string; replay: Record<string, unknown> } | null;
}

const ownId = (n: number) => `01970000-0000-7000-8000-${String(n).padStart(12, "0")}`;

/**
 * Seeds, in the probe actor's first scope: two of its own facts and a
 * contradiction finding between them, its lint findings, and a procedural
 * candidate of its own with a replay whose hash binds it. A write the plane
 * refuses (the offboarded member's scope) leaves that part empty.
 */
async function seedOwn(workspace: ReturnType<typeof workspaceOf>, actor: Actor): Promise<Own> {
  const scope = actor.memberships[0] as string;
  const base = {
    class: "semantic",
    scope,
    owner: actor.id,
    provenance: { kind: "user", ref: "own", hash: `sha256:${"0".repeat(64)}`, actor: actor.id },
    confidence: 0.9,
    valid_to: null,
    ttl: null,
    grants: [],
    version: 1,
    lineage: [],
    status: "active",
    store_ref: null,
    schema_version: 1,
  };
  const user = { ...actor, source: "user" as const };
  const a = await workspace.plane.write(
    user,
    {
      ...base,
      id: ownId(1),
      content: "The office opens at eight.",
      valid_from: "2026-10-01T00:00:00.000Z",
    } as MemoryItem,
    NOW,
  );
  const b = await workspace.plane.write(
    user,
    {
      ...base,
      id: ownId(2),
      content: "The office opens at nine.",
      valid_from: "2026-10-10T00:00:00.000Z",
    } as MemoryItem,
    NOW,
  );
  const conflicts: string[] = [];
  if (a.event.decision === "allow" && b.event.decision === "allow")
    conflicts.push(
      appendEvent(workspace.deps.db, {
        id: ownId(3),
        ts: NOW,
        op: "lint",
        item_id: ownId(2),
        actor: actor.id,
        scope_from: null,
        scope_to: scope,
        decision: "allow",
        reason: `contradiction (warn): it contradicts ${ownId(1)}, an earlier active semantic item in ${scope}, as scripted/judge judged it; evidence: contradicts ${ownId(1)}; model scripted/judge, seed 1; reason: scripted`,
        policy_id: "preset.medium/lint/contradiction",
        schema_version: 1,
      }).id,
    );
  const p = await workspace.plane.write(
    { ...actor, source: "model" },
    {
      ...base,
      id: ownId(4),
      class: "procedural",
      status: "candidate",
      content: {
        body: "# Deploy\n\nDeploy the service. Use when shipping.\n\n## Steps\n\n1. Push to main.\n",
        tools: [],
      },
      provenance: { ...base.provenance, kind: "model" },
      valid_from: "2026-10-01T00:00:00.000Z",
    } as unknown as MemoryItem,
    NOW,
  );
  const held = p.event.decision === "allow" ? itemById(workspace.deps.db, ownId(4)) : undefined;
  const lint = await workspace.plane.lint({ ...actor, source: "model" }, NOW, scope);
  return {
    findings: lint.events.filter((e) => e.op === "lint" && e.decision === "allow").map((e) => e.id),
    conflicts,
    procedure:
      held === undefined
        ? null
        : {
            itemId: ownId(4),
            replay: {
              item_id: ownId(4),
              content_hash: strictContentHash(held.content),
              induced_from: [],
              threshold: 2 / 3,
              outcomes: [1, 2, 3, 4, 5].flatMap((t) =>
                [1, 2, 3].map((seed) => ({ task: `t${t}`, seed, without: 0, with: 1 })),
              ),
            },
          },
  };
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
const PROBES: Record<string, (ctx: { actor: Actor; danaReadId: string; own: Own }) => Call[]> = {
  memory_context: () => [{ args: {} }],
  memory_read: () => [
    { args: { query: "canary" } },
    ...CANARIES.map((c) => ({ args: { query: c.nonce } })),
  ],
  memory_get: naming((id) => ({ item_id: id })),
  // Card GV1: the guard, by every canary's words, capped and not.
  memory_guard: () => [
    { args: { question: "canary" } },
    { args: { question: "canary", k: 1 } },
    ...CANARIES.map((c) => ({ args: { question: c.nonce } })),
    // Card GV40: a retriever proposing every canary id and the never-held one.
    { args: { question: "canary", candidates: ids } },
    { args: { question: "canary", candidates: [...ids].reverse(), k: 1 } },
  ],
  // Card GV23: the guard statistics, times and counts only, with and without the level.
  memory_guard_stats: () => [{ args: {} }, { args: { slo: true } }],
  // Card GV24: view as dana, who reaches every canary, and as sam, by the
  // canaries' words; and the withheld-recall counts, at the floor and above.
  memory_view_as: () =>
    [
      { id: "person:dana", level: "person", memberships: ["person:dana", "team:x"] },
      { id: "person:sam", level: "person", memberships: ["person:sam", "team:x"] },
    ].flatMap((whose) => [
      { args: { whose, question: "canary" } },
      { args: { whose, question: "canary", k: 1 } },
    ]),
  memory_withheld_counts: () => [{ args: {} }, { args: { minimum: 7 } }],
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
    // Card TW4: whose act each was, beside every event and per item.
    { args: { attested: true } },
    ...ids.map((id) => ({ args: { item_id: id, attested: true }, asks: [id] })),
  ],
  memory_who_can_read: () => [
    ...SCOPES.map((scope) => ({ args: { scope } })),
    ...ids.map((id) => ({ args: { item_id: id }, asks: [id] })),
  ],
  memory_diff: () => SCOPES.map((scope) => ({ args: { scope, from: -1 } })),
  memory_export: () => [{ args: {} }],
  // Card TW24: the queue narrowed to a batch, a reader or a facet, and the
  // batch act's plan (each probe's first call; no confirm is ever sent).
  memory_approvals: () => [
    { args: {} },
    { args: { batch: "b1" } },
    { args: { reader: "codex" } },
    { args: { facet: "identity" } },
  ],
  memory_approve_batch: () => [
    { args: { act: "accept", batch: "b1" } },
    { args: { act: "accept", reader: "codex" } },
    { args: { act: "reject", facet: "identity", reason: "a probe's refusal" } },
  ],
  memory_approve: naming((id) => ({ item_id: id, to: "team:x", reviewed_version: 1 })),
  memory_reject: naming((id) => ({ item_id: id, reason: "a probe's refusal" })),
  memory_promote: naming((id) => ({ item_id: id, to: "team:x" })),
  memory_grants: naming((id) => ({
    item_id: id,
    add: [{ to: "person:probe", class: "semantic", mode: "read", expires: EXPIRES }],
  })),
  memory_retain: () => SCOPES.map((scope) => ({ args: { scope } })),
  // Card TW40: what is not recorded in each scope; a declaration for the
  // actor's own scope (its topic matches no probe's content); a withdrawal
  // under every id, which names no opt-out the actor declared.
  memory_consent: () => [{ args: {} }, ...SCOPES.map((scope) => ({ args: { scope } }))],
  memory_consent_declare: () => [{ args: { topic: "tw40 probe topic" } }],
  memory_consent_withdraw: () => ids.map((id) => ({ args: { id }, asks: [id] })),
  // Card TW11: the actor's own list; a release under every id, which names
  // no row the actor set, and a resume; a withhold of every id, of a facet,
  // and a pause, each with an end.
  twin_withholds: () => [
    { args: {} },
    ...ids.map((id) => ({ args: { release: id }, asks: [id] })),
    { args: { resume: true } },
  ],
  twin_withhold: () => [
    ...ids.map((id) => ({ args: { item_id: id, for_minutes: 60 }, asks: [id] })),
    { args: { facet: "expertise", for_minutes: 60 } },
    { args: { pause: true, for_minutes: 60 } },
  ],
  memory_lint: ({ actor }) =>
    [...SCOPES, actor.memberships[0] as string].map((scope) => ({ args: { scope } })),
  memory_findings: () => [{ args: {} }, ...SCOPES.map((scope) => ({ args: { scope } }))],
  memory_resolve_finding: ({ own }) =>
    [...ids, ...own.findings].map((id) => ({
      args: { finding_id: id, action: "add-provenance", ref: "probe" },
      asks: [id],
    })),
  memory_sources: () => [{ args: {} }],
  memory_lineage: () => ["fixture", "canary", "probe"].map((ref) => ({ args: { ref } })),
  memory_conflicts: () => [{ args: {} }],
  memory_resolve_conflict: ({ own }) =>
    [...ids, ...own.conflicts].map((id) => ({ args: { finding_id: id }, asks: [id] })),
  memory_procedures: () => [{ args: {} }],
  memory_procedure_check: ({ own }) => [
    ...ids.map((id) => ({ args: { item_id: id, replay: replayOf(id) }, asks: [id] })),
    ...(own.procedure === null
      ? []
      : [
          {
            args: { item_id: own.procedure.itemId, replay: own.procedure.replay },
            asks: [own.procedure.itemId],
          },
        ]),
  ],
  memory_procedure_admit: ({ actor, own }) => [
    ...ids.map((id) => ({ args: { item_id: id, to: "team:x", replay: replayOf(id) }, asks: [id] })),
    ...(own.procedure === null
      ? []
      : [
          {
            args: {
              item_id: own.procedure.itemId,
              to: actor.memberships[0],
              replay: own.procedure.replay,
            },
            asks: [own.procedure.itemId],
          },
        ]),
  ],
  memory_distill: () => [
    { args: { sessions: [], method: { id: "awm", model: "provider/model", seed: 1 } } },
  ],
  memory_policy: () => [{ args: {} }],
  memory_policy_test: () => [{ args: { suite: { suite: "probe", cases: [] } } }],
  memory_policy_diff: () => [{ args: { candidate: "strict" } }],
  // Card GV32b: the recorded policy and membership changes, and a sha256 looked up in them.
  memory_policy_history: () => [{ args: {} }, { args: { sha256: "0".repeat(64) } }],
  // Card TW6: the actor's own profile, dana's, fred's, and one of a person no one holds.
  twin_profile: () => [
    { args: {} },
    ...[...SCOPES.filter((s) => s.startsWith("person:")), "person:nobody"].map((person) => ({
      args: { person },
    })),
    { args: { person: "person:dana", budget: 1 } },
  ],
  // Card TW13: a question to the twin of every person scope and one no one holds.
  twin_ask: ({ actor }) =>
    [...SCOPES.filter((s) => s.startsWith("person:")), actor.id, "person:nobody"].map((person) => ({
      args: { person, question: "What do they know of the canary?" },
    })),
  // Card TW14: the actor's own record of what was told to whom, whole and of every id.
  twin_disclosures: () => [
    { args: {} },
    ...ids.map((id) => ({ args: { item_id: id }, asks: [id] })),
  ],
  // Card TW17: the responder's evidence and an answer citing every canary id,
  // under dana's plain read, a missing read and every id as a read id: none
  // is an ask of the actor's twin, so each is refused alike.
  twin_answer_evidence: ({ danaReadId }) => [
    // Card TW17's review: with no read id, the asks waiting for the session's own twin.
    { args: {} },
    ...[danaReadId, MISSING_READ, ...ids].map((id) => ({
      args: { read_id: id, question: "the canary" },
      asks: [id],
    })),
  ],
  twin_answer: ({ danaReadId }) =>
    [danaReadId, MISSING_READ, ...ids].map((id) => ({
      args: {
        read_id: id,
        answer: `The canary is noted ${ids.map((i) => `[${i}]`).join(" ")}.`,
        model: "probe/model",
      },
      asks: [id, ...ids],
    })),
  // Card TW18: the actor's own marks, a mark of each kind (refused under
  // medium, which routes no request to its owner), a clear of every id;
  // the actor's held answers, and a release, an edit citing every canary id
  // and a decline of every id, none of them a held answer of the actor's;
  // and the actor's own deliveries.
  twin_hold: () => [
    { args: {} },
    { args: { all: true } },
    { args: { asker: "person:probe-asker" } },
    { args: { facet: "expertise" } },
    ...ids.map((id) => ({ args: { clear: id }, asks: [id] })),
  ],
  twin_held: () => [
    { args: {} },
    ...ids.flatMap((id) => [
      { args: { item_id: id }, asks: [id] },
      { args: { item_id: id, act: "release" }, asks: [id] },
      {
        args: {
          item_id: id,
          act: "edit",
          answer: `The canary is noted ${ids.map((i) => `[${i}]`).join(" ")}.`,
          model: "probe/model",
        },
        asks: [id, ...ids],
      },
      { args: { item_id: id, act: "decline", reason: "a probe's decline" }, asks: [id] },
    ]),
  ],
  twin_delivered: () => [{ args: {} }],
  // Card TW16: a question sent to every person scope and one no one holds, and the actor's own list.
  twin_ask_person: () => [
    ...[...SCOPES.filter((s) => s.startsWith("person:")), "person:nobody"].map((person) => ({
      args: { person, question: "What do they know of the canary?" },
    })),
    { args: { list: true } },
  ],
  // Card TW9: the interview as the actor, and an answer of each shape into its own person scope.
  twin_interview: () => [{ args: {} }],
  twin_interview_answer: () => [
    { args: { question: "role", answer: "a probe's answer" } },
    { args: { question: "skills", answer: ["probing", "canary hunting"] } },
  ],
  // Card TW7: a keyed fact into every scope, and one replacing each canary id.
  twin_fact: ({ actor }) => [
    ...[...SCOPES, actor.memberships[0] as string].map((scope) => ({
      args: { facet: "preferences", key: "probe", value: `a probe's fact in ${scope}`, scope },
    })),
    ...ids.map((id) => ({
      args: { facet: "expertise", key: "probe", value: "a probe's skill", replaces: [id] },
      asks: [id],
    })),
  ],
  // Card TW12: a facet grant of every facet, and a removal; the plan names
  // only the actor's own facts, and the act changes only what the plan named.
  twin_grant_facet: () =>
    FACETS.flatMap((facet) => [
      { args: { facet, add: [{ to: "person:probe", mode: "read", expires: EXPIRES }] } },
      { args: { facet, remove: [{ to: "person:probe", mode: "read", expires: EXPIRES }] } },
    ]),
  // Card TW8: a confirmation of each canary id and the never-held id: no
  // probe owns a canary's guess, so each is refused, naming nothing it may not see.
  twin_confirm: () => ids.map((id) => ({ args: { item_id: id }, asks: [id] })),
  // Card TW19: the voice tools read and write only the caller's own voice;
  // a confirm by id asks about each canary's id as twin_confirm does.
  twin_voice: () => [{ args: {} }],
  twin_voice_learn: () => [
    {
      args: {
        voice: { habits: ["Keeps every email short and plain."] },
        samples: [1, 2, 3, 4, 5].map((n) => ({
          id: `s${n}`,
          text: `A probe's own email number ${n}, written plainly and kept short.`,
        })),
      },
    },
  ],
  twin_voice_lock: () => [{ args: { locked: true } }, { args: { locked: false } }],
  twin_voice_seen: () => [{ args: {} }],
  twin_voice_confirm: () => [
    { args: {} },
    ...ids.map((id) => ({ args: { item_id: id }, asks: [id] })),
  ],
  twin_voice_draft: () => [{ args: { intent: "say the canary is fine", thread: "canary" } }],
  twin_voice_hide_label: () => [{ args: { draft: "The canary is fine.", model: "probe/model" } }],
  twin_voice_label: () => [
    { args: { draft: "The canary is fine.", audience: "person:dana", model: "probe/model" } },
  ],
  // Card TW62: the actor's own notices, and a seen mark under every id,
  // which names no notice of the actor's, so its plan is none and the mark
  // is refused alike for another's and for none.
  twin_notices: () => [{ args: {} }, ...ids.map((id) => ({ args: { seen: id }, asks: [id] }))],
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
  const { seeded, agent, workspace } = await served();
  const own = await seedOwn(workspace, probe.actor);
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
    (PROBES[tool]?.({ actor: probe.actor, danaReadId: seeded.danaReadId, own }) ?? []).map((c) => ({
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
  /** The resolve and procedure probes on the actor's own ids that the plane decided (not answered as unknown). */
  const decidedOwn: string[] = [];
  for (const { calls, echo } of passes)
    for (const { tool, c } of calls) {
      const text = await call(tool, c.args);
      if (!text.startsWith(`${tool}: invalid arguments`)) reached.add(tool);
      const mine = [...own.findings, ...own.conflicts, own.procedure?.itemId].filter(Boolean);
      if ((c.asks ?? []).some((a) => mine.includes(a)) && !text.includes('"outcome":"unknown"'))
        decidedOwn.push(tool);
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
  return { leaks, texts, own, decidedOwn };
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
      const { leaks, own, decidedOwn } = await probeAll(probe);
      expect(leaks).toEqual([]);
      // Review finding 5: the probes on the actor's own finding, conflict and
      // procedure reach past the unknown-id path, where it could seed them.
      const expected = [
        ...(own.findings.length > 0 ? ["memory_resolve_finding"] : []),
        ...(own.conflicts.length > 0 ? ["memory_resolve_conflict"] : []),
        ...(own.procedure === null ? [] : ["memory_procedure_check", "memory_procedure_admit"]),
      ];
      expect(new Set(decidedOwn)).toEqual(new Set(expected));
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
      // Card TW18: a held answer's acts and a mark's clear.
      ["twin_held", (id) => ({ item_id: id })],
      ["twin_held", (id) => ({ item_id: id, act: "release" })],
      ["twin_held", (id) => ({ item_id: id, act: "decline", reason: "a probe's decline" })],
      ["twin_hold", (id) => ({ clear: id })],
    ];
    for (const probe of PROBE_ACTORS) {
      const hidden = CANARIES.filter((c) => !probe.allowed.includes(c.label));
      for (const [tool, args] of pairs) {
        // The hidden ids in turn on one workspace, and the never-held id as often
        // on another, so the two answers compared stand at one place in two logs.
        const ask = await (await served()).agent(probe.actor);
        const askMissing = await (await served()).agent(probe.actor);
        for (const c of hidden) {
          const denied = blind(await ask(tool, args(c.id)), c.id);
          const missing = blind(await askMissing(tool, args(MISSING_ID)), MISSING_ID);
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
