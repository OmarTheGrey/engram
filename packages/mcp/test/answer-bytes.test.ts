// Card GV59e2: what an agent pays for, counted in bytes. A harness puts the
// tool list in front of its model whole, and of each answer one part alone,
// the structured content when there is any (Claude Code, Codex) or the text.
// So the list says nothing twice, each answer says all it has in whichever
// part is read, and both stay under a budget that a planted regression
// breaks.
import type { Actor } from "@engram/core";
import { createEngramClient } from "@engram/sdk";
import { Type } from "typebox";
import { Value } from "typebox/value";
import { describe, expect, it } from "vitest";
import { countingDb } from "../../core/bench/count.ts";
import {
  type AgentTool,
  ANSWER_META,
  answered,
  answerFields,
  compactSchema,
  lean,
} from "../src/agent/kit.ts";
import { agentToolList, agentTools, parametersOf } from "../src/agent/profile.ts";
import { agentClient, agentWorkspace, TEAM_ITEM } from "./agent-helpers.ts";
import { id } from "./helpers.ts";

const bytes = (value: unknown) =>
  Buffer.byteLength(typeof value === "string" ? value : JSON.stringify(value));

/**
 * The most bytes `tools/list` takes, by toolset, core beside each. A card
 * that adds a tool or an argument raises its own line by what it adds.
 */
const LIST_BUDGET: Readonly<Record<string, number>> = {
  core: 6_650,
  govern: 4_700,
  versions: 620,
  // 368 of them card GV59d4m's: memory_events by order, before, scope, op, actor, decision and with counts.
  audit: 3_900,
  review: 5_150,
  quality: 3_350,
  procedures: 3_400,
  policy: 2_200,
  twin: 18_550,
};

const listed = (toolset: string) =>
  agentToolList().filter(
    (t) => agentTools().find((x) => x.name === t.name)?.toolset === toolset,
  ) as { name: string; description: string; inputSchema: unknown }[];

/** What a tool list says for nothing: each found as `<tool>: <what>`. */
function said(list: readonly Record<string, unknown>[]): string[] {
  const out: string[] = [];
  const walk = (tool: string, v: unknown) => {
    if (v === null || typeof v !== "object") return;
    const o = v as Record<string, unknown>;
    if (Array.isArray(o.anyOf) && o.anyOf.every((s) => "const" in (s as object)))
      out.push(`${tool}: a choice between words written as a union`);
    if (JSON.stringify(o.patternProperties) === '{"^.*$":{}}')
      out.push(`${tool}: an open record written as a pattern`);
    for (const x of Object.values(o)) walk(tool, x);
  };
  for (const t of list) {
    const name = String(t.name);
    if ("title" in t) out.push(`${name}: its title twice`);
    if (/\b(card [A-Z]+\d|ADR \d)/.test(JSON.stringify(t)))
      out.push(`${name}: a card or a decision record, which an agent cannot open`);
    walk(name, t.inputSchema);
  }
  return out;
}

describe("the tool list", () => {
  it("says nothing twice and nothing an agent cannot use", () => {
    expect(said(agentToolList())).toEqual([]);
  });

  it("finds each planted repetition", () => {
    const [first] = agentToolList();
    const plant = (more: Record<string, unknown>) => said([{ ...first, ...more }]);
    expect(plant({ title: "Memory context" })).toHaveLength(1);
    expect(plant({ description: "As card GV7 says." })).toHaveLength(1);
    const choice = Type.Union([Type.Literal("a"), Type.Literal("b")]);
    expect(
      plant({ inputSchema: JSON.parse(JSON.stringify(Type.Object({ choice }))) }),
    ).toHaveLength(1);
    expect(
      plant({ inputSchema: { properties: { any: Type.Record(Type.String(), Type.Unknown()) } } }),
    ).toHaveLength(1);
  });

  it("keeps each toolset within its bytes, which its uncompacted schemas break", () => {
    for (const [toolset, budget] of Object.entries(LIST_BUDGET)) {
      const size = bytes(listed(toolset));
      expect(size, toolset).toBeLessThanOrEqual(budget);
    }
    // Planted: the schemas as TypeBox writes them, and the title beside itself.
    const before = agentTools()
      .filter((t) => t.toolset === "twin")
      .map((t) => ({
        ...{ name: t.name, title: t.title, description: t.description, inputSchema: t.parameters },
        annotations: { title: t.title, ...t.annotations },
      }));
    expect(bytes(before)).toBeGreaterThan(LIST_BUDGET.twin as number);
  });
});

describe("a compacted schema", () => {
  const choice = Type.Union([Type.Literal("a"), Type.Literal("b")], { description: "d" });
  it("allows what the schema allows", () => {
    const schema = Type.Object({
      choice,
      mixed: Type.Optional(Type.Union([choice, Type.Record(Type.String(), Type.Unknown())])),
      time: Type.Optional(Type.Union([Type.Integer({ minimum: -1 }), Type.String()])),
    });
    const small = compactSchema(schema) as typeof schema;
    expect(JSON.parse(JSON.stringify(small)).properties.choice).toEqual({
      type: "string",
      enum: ["a", "b"],
      description: "d",
    });
    for (const v of [
      { choice: "a" },
      { choice: "c" },
      { choice: 1 },
      {},
      { choice: "b", mixed: "a" },
      { choice: "b", mixed: "z" },
      { choice: "b", mixed: { any: [1] } },
      { choice: "b", mixed: 4 },
      { choice: "b", time: -2 },
      { choice: "b", time: "then" },
    ])
      expect(Value.Check(small, v), JSON.stringify(v)).toBe(Value.Check(schema, v));
  });

  it("judges every tool's call as its own schema does, each argument also missing and misspelt", () => {
    for (const t of agentTools()) {
      const example = t.example as Record<string, unknown>;
      const calls: Record<string, unknown>[] = [example, {}];
      const all = (t.parameters as unknown as { properties?: Record<string, unknown> }).properties;
      for (const k of Object.keys(all ?? {})) {
        const { [k]: _gone, ...without } = example;
        calls.push(without);
        for (const v of ["nonsense", "strict", "identity", "read", "person", 3, true, {}, [], [{}]])
          calls.push({ ...example, [k]: v });
      }
      for (const c of calls)
        expect(Value.Check(parametersOf(t), c), `${t.name} ${JSON.stringify(c)}`).toBe(
          Value.Check(t.parameters, c),
        );
    }
  });
});

describe("a lean record", () => {
  const item = {
    ...{ id: "i", scope: "org", owner: "o", provenance: { ref: "r" }, status: "active" },
    ...{ valid_to: null, ttl: null, grants: [], lineage: [], store_ref: { key: "k" } },
    schema_version: 1,
  };
  it("drops what says nothing, and an event's item what the event said", () => {
    const event = {
      ...{ id: "e", ts: "t", op: "write", decision: "allow", policy_id: "p" },
      ...{ item_id: "i", scope_from: null, scope_to: "org", item, schema_version: 3 },
    };
    expect(lean({ events: [event] })).toEqual({
      events: [
        {
          ...{ id: "e", ts: "t", op: "write", decision: "allow", policy_id: "p" },
          ...{ item_id: "i", scope_to: "org" },
          item: { owner: "o", provenance: { ref: "r" }, status: "active" },
        },
      ],
    });
  });
  it("keeps what says something, and every field of what is no such record", () => {
    const held = { ...item, valid_to: "2027", grants: [{ to: "s" }], scope: "team:x" };
    expect(lean(held)).toMatchObject({ valid_to: "2027", grants: [{ to: "s" }], scope: "team:x" });
    const policy = { retention: [{ ttl: null, budget: null }], schema_version: 2, grants: [] };
    expect(lean(policy)).toEqual(policy);
  });
});

/** The bytes a model is given of an answer: the structured content when there is any, else the text. */
const given = (r: { content: { text?: string }[]; structuredContent?: unknown }) =>
  bytes(r.structuredContent ?? r.content.map((c) => c.text ?? "").join("\n"));

describe("an answer", () => {
  const sam: Actor = { id: "person:sam", level: "person", memberships: ["person:sam"] };
  const ask = async (name: string, args: Record<string, unknown> = {}, as?: Actor) => {
    const { mcp } = await agentClient(await agentWorkspace(), as);
    return (await mcp.callTool({ name, arguments: args })) as {
      content: { text?: string }[];
      structuredContent?: Record<string, unknown>;
      isError?: boolean;
      _meta?: Record<string, unknown>;
    };
  };

  it("in words is in the text alone, so the recalled words reach the model whichever part is read", async () => {
    for (const [name, args] of [
      ["memory_read", { query: "release freeze" }],
      ["memory_guard", { question: "When does the release freeze start?" }],
      ["memory_get", { item_id: id(101) }],
    ] as const) {
      const r = await ask(name, args);
      expect(r.structuredContent, name).toBeUndefined();
      expect(r.content[0]?.text, name).toContain("<engram:memory ");
      expect(answerFields(r), name).toMatchObject({ count: 1 });
      expect(JSON.stringify(r._meta?.[ANSWER_META]), name).not.toContain("freeze starts");
    }
  });

  it("that refuses or plans gives its reason, its rule and its next: line, whichever part is read", async () => {
    const refused = await ask("memory_get", { item_id: id(101) }, sam);
    expect(refused.structuredContent).toBeUndefined();
    expect(refused.content[0]?.text).toMatch(/names no item you may read\nnext: /);
    expect(answerFields(refused)).toEqual({ outcome: "unknown" });
    const plan = await ask("memory_promote", { item_id: TEAM_ITEM, to: "org" });
    expect(plan.structuredContent).toBeUndefined();
    expect(plan.content[0]?.text).toMatch(/^plan: .*\nconfirm: \S+\nnext: /);
  });

  it("in words names the rule it was decided under, once", async () => {
    const stored = await ask("memory_write", { scope: "person:dana", content: "A new fact." });
    expect(stored.content[0]?.text).toMatch(
      /^stored \S+ in person:dana as active\nrule: preset\.medium\/write\/person$/,
    );
    // The rule, then what to do next: a `next:` line ends an answer.
    const newer = await ask("memory_write", {
      ...{ scope: "person:dana", content: "The release freeze starts on 21 December." },
      supersedes: id(101),
    });
    expect(newer.content[0]?.text).toMatch(/^stored .*\nrule: \S+\nnext: memory_supersede [^\n]+$/);
    const read = await ask("memory_read", { query: "release freeze" });
    expect(read.content[0]?.text).not.toContain("rule: ");
  });

  it("in data is the same JSON in both parts, with no space that says nothing", async () => {
    const r = await ask("memory_who_can_read", { item_id: TEAM_ITEM });
    expect(r.content[0]?.text).toBe(JSON.stringify(r.structuredContent));
  });

  /** The most bytes a model is given of each answer, over the three fixture memories and dana's team item. */
  const ANSWER_BUDGET: readonly (readonly [string, Record<string, unknown>, number])[] = [
    ["memory_context", {}, 2_250],
    ["memory_read", { query: "release freeze" }, 330],
    ["memory_guard", { question: "When does the release freeze start?" }, 400],
    ["memory_events", { limit: 4 }, 2_850],
    ["memory_who_can_read", { item_id: TEAM_ITEM }, 1_000],
    ["memory_sources", {}, 160],
    ["memory_export", { limit: 2 }, 2_450],
  ];
  it("keeps within its bytes", async () => {
    for (const [name, args, budget] of ANSWER_BUDGET)
      expect(given(await ask(name, args)), name).toBeLessThanOrEqual(budget);
  });

  it("of an export comes a page at a time, and every row is reached", async () => {
    const { mcp } = await agentClient(await agentWorkspace());
    const ids: string[] = [];
    let after: string | null = null;
    for (let i = 0; i < 9; i++) {
      const r = await mcp.callTool({
        name: "memory_export",
        arguments: { limit: 2, ...(after === null ? {} : { after }) },
      });
      const e = answerFields(r) as { rows: { item: { id: string } }[]; next_after: string | null };
      expect(e.rows.length).toBeLessThanOrEqual(2);
      ids.push(...e.rows.map((x) => x.item.id));
      after = e.next_after;
      if (after === null) break;
    }
    expect([...ids].sort()).toEqual([id(100), id(101), id(102), TEAM_ITEM]);
    const coded = (x: unknown) => Buffer.from(JSON.stringify(x)).toString("base64url");
    const place = [0, 1, "", id(100)];
    for (const wrong of [
      ...["no such row", id(100), "", "|", coded(null), coded([]), coded([null, null, null])],
      ...[coded([place]), coded([place, "00", null]), coded([place, null, "x"])],
      ...[coded([[0, "1", id(1)], null, null]), coded([[0, 1, "", 7], null, null])],
      // A place by time, on a log that tells a seq; and a place written otherwise than it is given.
      coded([[0, "2026-10-01T00:00:00.000Z", id(1), id(100)], null, null]),
      `${coded([place, null, null])}=`,
    ]) {
      const r = await mcp.callTool({ name: "memory_export", arguments: { after: wrong } });
      expect(r.isError, wrong).toBe(true);
    }
  });

  /** What each page of an export holds, the log changed by `between` before every page after the first. */
  interface Exported {
    rows: { item: { id: string }; events: { seq?: number }[] }[];
    left_out?: { item_id: string }[];
    left_out_from_start?: boolean;
    next_after: string | null;
  }
  const exportPages = async (
    change: (page: number, e: Exported) => void,
    args: Record<string, unknown>,
  ) => {
    const ws = await agentWorkspace();
    let n = 0;
    const client = createEngramClient({
      baseUrl: "http://127.0.0.1:7313",
      fetch: async (request) => {
        const r = await ws.app.fetch(request);
        if (!request.url.endsWith("/export")) return r;
        const e = (await r.json()) as Exported;
        change(n++, e);
        return Response.json(e);
      },
    });
    const { call } = await agentClient(ws, undefined, { client });
    const pages: Exported[] = [];
    let after: string | null = null;
    do {
      const r = await call("memory_export", { ...args, ...(after === null ? {} : { after }) });
      expect(r.isError, r.text).toBe(false);
      pages.push(r.structured as unknown as Exported);
      after = pages.at(-1)?.next_after ?? null;
    } while (after !== null && pages.length < 20);
    return pages;
  };
  const left = (x: string) => ({ item_id: x, portability: "adopted", reason: "r", next: null });
  const ADOPTED = "00000000-0000-7000-8000-000000000000";
  const rowsOf = (pages: Exported[]) => pages.flatMap((p) => p.rows.map((r) => r.item.id));

  it.each([
    ["by each row's first event", true],
    ["by its time and id where a server tells no seq", false],
  ])(
    "of an export misses no row adopted between two pages, nor stops at one erased: %s",
    async (_how, seqs) => {
      const pages = await exportPages(
        (page, e) => {
          const like = e.rows[0] as Exported["rows"][number];
          if (page > 0) {
            // Adopted since, under an id before every other; and the row the page before ended with, gone.
            const event = {
              ...like.events[0],
              id: id(900),
              seq: 900,
              ts: "2026-12-31T00:00:00.000Z",
            };
            e.rows = e.rows.filter((r) => r.item.id !== id(101));
            e.rows.unshift({ ...like, item: { ...like.item, id: ADOPTED }, events: [event] });
          }
          if (!seqs) for (const r of e.rows) for (const v of r.events) delete v.seq;
        },
        { limit: 2 },
      );
      expect(rowsOf(pages)).toEqual([id(100), id(101), id(102), TEAM_ITEM, ADOPTED]);
    },
  );

  /** Ids a log may hold, which no separator and no encoding of one tells apart. */
  const ODD = ["a b", "a|b", "a\nb", "a\ud800", "a\ufffd", "a"];
  it.each([
    ["by seq", true],
    ["by time", false],
  ])("of an export goes on from any id, in the order of its code units: %s", async (_how, seqs) => {
    const pages = await exportPages(
      (_page, e) => {
        const like = e.rows[0] as Exported["rows"][number];
        // One event time for all, so the ids alone tell the places apart.
        e.rows = ODD.map((x, i) => {
          const event = { ...like.events[0], id: seqs ? id(900 + i) : x, seq: 7 };
          return { ...like, item: { ...like.item, id: x }, events: [event] };
        });
        if (!seqs) for (const r of e.rows) for (const v of r.events) delete v.seq;
        e.left_out = ODD.map((x) => left(x));
      },
      { limit: 1, portable: true, explain: true },
    );
    const inOrder = [...ODD].sort();
    expect(inOrder.indexOf("a\ud800")).toBeLessThan(inOrder.indexOf("a\ufffd"));
    expect(rowsOf(pages)).toEqual(inOrder);
    expect(pages.flatMap((p) => p.left_out?.map((l) => l.item_id) ?? [])).toEqual(inOrder);
    expect(pages).toHaveLength(2 * ODD.length);
  });

  it("of what an export left out tells apart two ids that only a lone surrogate does", async () => {
    const pages = await exportPages(
      (page, e) => {
        e.rows = [];
        // The one said first is gone, and its look-alike is there in its place.
        e.left_out = [page === 0 ? "a\ud801" : "a\ud800", "b"].map((x) => left(x));
      },
      { limit: 1, portable: true, explain: true },
    );
    expect(pages.map((p) => [p.left_out?.[0]?.item_id, p.left_out_from_start === true])).toEqual([
      ["a\ud801", false],
      ["a\ud800", true],
      ["b", false],
    ]);
  });

  it("of an export that explains what it left out says that a page at a time too, and starts it again when it changed", async () => {
    const pages = await exportPages(
      (page, e) => {
        e.left_out = [id(1), id(2), id(3)].map(left);
        // One more was adopted after the page that said the first two.
        if (page > 2) e.left_out.unshift(left(ADOPTED));
      },
      { limit: 2, portable: true, explain: true },
    );
    for (const p of pages) expect(p.rows.length + (p.left_out?.length ?? 0)).toBeLessThanOrEqual(2);
    expect(rowsOf(pages)).toEqual([id(100), id(101), id(102), TEAM_ITEM]);
    expect(pages.map((p) => p.left_out?.map((l) => l.item_id))).toEqual([
      [],
      [],
      [id(1), id(2)],
      [ADOPTED, id(1)],
      [id(2), id(3)],
    ]);
    expect(pages.map((p) => p.left_out_from_start === true)).toEqual([
      false,
      false,
      false,
      true,
      false,
    ]);
  });

  it("breaks its bytes with a planted regression: its JSON spaced, or its records whole", async () => {
    const ws = await agentWorkspace();
    const events = ws.workspace.plane.events();
    const [, , budget] = ANSWER_BUDGET.find(
      ([n]) => n === "memory_events",
    ) as (typeof ANSWER_BUDGET)[3];
    const now = answered({ events: events.slice(0, 4), next_after: null });
    expect(bytes(JSON.stringify(now.structured, null, 2))).toBeGreaterThan(budget);
    expect(bytes({ events: events.slice(0, 4), next_after: null })).toBeGreaterThan(budget);
  });
});

describe("what a tool asks of the log", () => {
  /** The statements a call runs (packages/core/bench/count.ts). */
  const counted = async (name: string, args: Record<string, unknown>, times = 1) => {
    let counting: ReturnType<typeof countingDb> | undefined;
    const ws = await agentWorkspace(undefined, {
      wrap: (raw) => {
        counting = countingDb(raw);
        return counting.db;
      },
    });
    const { mcp } = await agentClient(ws);
    // Once first: what the first call of a session alone asks is no part of a call.
    await mcp.callTool({ name, arguments: args });
    counting?.reset();
    for (let i = 0; i < times; i++) await mcp.callTool({ name, arguments: args });
    return counting?.counts().statements ?? -1;
  };
  const STATEMENTS: readonly (readonly [string, Record<string, unknown>, number])[] = [
    ["memory_guard", { question: "When does the release freeze start?" }, 15],
    ["memory_read", { query: "release freeze" }, 13],
    // One of them keeps the totals of the log's pages (card GV59d4m, ADR 0080).
    ["memory_write", { scope: "person:dana", content: "The queue drains at noon." }, 23],
    ["memory_context", {}, 13],
    ["memory_who_can_read", { item_id: TEAM_ITEM }, 5],
    ["memory_policy", {}, 0],
  ];
  it("stays within its statements, which the same call made twice breaks", async () => {
    for (const [name, args, budget] of STATEMENTS) {
      const once = await counted(name, args);
      expect(once, name).toBeLessThanOrEqual(budget);
      if (budget > 0) expect(await counted(name, args, 2), name).toBeGreaterThan(budget);
    }
  });

  it("memory_context asks its five questions at once, not one after another", async () => {
    const ws = await agentWorkspace();
    let waiting = 0;
    let most = 0;
    const client = createEngramClient({
      baseUrl: "http://127.0.0.1:7313",
      fetch: async (request) => {
        most = Math.max(most, ++waiting);
        await new Promise((r) => setImmediate(r));
        waiting--;
        return ws.app.fetch(request);
      },
    });
    const { call } = await agentClient(ws, undefined, { client });
    expect((await call("memory_context")).structured).toMatchObject({ plane: "ok" });
    expect(most).toBe(5);
  });
});

/** So a tool added later is held to the same: its schema is listed as it is checked. */
it("lists each tool by the schema its calls are checked by", () => {
  const list = agentToolList();
  for (const t of agentTools() as AgentTool[])
    expect(list.find((x) => x.name === t.name)?.inputSchema).toEqual(
      JSON.parse(JSON.stringify(parametersOf(t))),
    );
});
