// Card GV10 over MCP (plan rule 8; its fix pass): under a policy that sets
// clearance, memory_read, memory_get, memory_why_not and memory_guard take
// a `purpose`, which selects the asker's clearance for it. sam, a member of
// team:x at the person level, reaches general items at private; for payroll
// he reaches pay items at sensitive and nothing in health. dana's sensitive
// pay note in team:x is out of his reach without the purpose and in it for
// payroll; her health note is out of it either way. A purpose the policy
// does not list is refused (invalid) on each tool.
import { loadPreset, type MemoryItem, type Policy } from "@engram/core";
import { describe, expect, it } from "vitest";
import { agentClient, agentWorkspace, DANA_X, SAM, userItem } from "./agent-helpers.ts";
import { id, NOW } from "./helpers.ts";

const PAY = id(110);
const HEALTH = id(111);

function clearancePolicy(): Policy {
  return {
    ...loadPreset("medium"),
    id: "test.gv10-mcp",
    purposes: { list: ["payroll", "support"], reach: [{ purpose: "support", level: "normal" }] },
    sensitivity: {
      categories: ["general", "pay", "health"],
      clearance: [
        { reader: "person", reach: { general: "private" } },
        { reader: "person", purpose: "payroll", reach: { general: "normal", pay: "sensitive" } },
        { reader: "person", purpose: "support", reach: { general: "sensitive" } },
      ],
    },
  } as Policy;
}

async function world() {
  const ws = await agentWorkspace(clearancePolicy());
  const dana = { ...DANA_X, source: "user" as const };
  const labelled = (n: number, content: string, sensitivity: string, category: string) =>
    ({
      ...userItem(n, "team:x", content),
      sensitivity,
      category,
      schema_version: 2,
    }) as MemoryItem;
  for (const it of [
    labelled(110, "The payroll run for the team closes on the 25th.", "sensitive", "pay"),
    labelled(111, "The payroll lead is on sick leave this week.", "normal", "health"),
  ]) {
    const r = await ws.workspace.plane.write(dana, it, NOW);
    expect(r.event.decision, r.event.reason).toBe("allow");
  }
  const { call } = await agentClient(ws, SAM);
  return { ws, call };
}

describe("a purpose over MCP under clearance (card GV10)", () => {
  it("memory_read: for payroll the pay note and not the health note; without it neither; an unlisted purpose is refused", async () => {
    const { call } = await world();
    const forPayroll = await call("memory_read", { query: "payroll", purpose: "payroll" });
    expect(forPayroll.isError, forPayroll.text).toBe(false);
    expect(forPayroll.text).toContain(PAY);
    expect(forPayroll.text).not.toContain(HEALTH);
    const plain = await call("memory_read", { query: "payroll" });
    expect(plain.isError, plain.text).toBe(false);
    expect(plain.text).not.toContain(PAY);
    expect(plain.text).not.toContain(HEALTH);
    const wrong = await call("memory_read", { query: "payroll", purpose: "marketing" });
    expect(wrong.isError).toBe(true);
    expect(wrong.text).toMatch(/purpose/);
  });

  it("memory_get: the pay note by id for payroll, unknown without it, the health note unknown for payroll; an unlisted purpose is refused", async () => {
    const { call } = await world();
    const got = await call("memory_get", { item_id: PAY, purpose: "payroll" });
    expect(got.isError, got.text).toBe(false);
    expect(got.text).toContain("closes on the 25th");
    const plain = await call("memory_get", { item_id: PAY });
    expect(plain.text).not.toContain("closes on the 25th");
    const health = await call("memory_get", { item_id: HEALTH, purpose: "payroll" });
    expect(health.text).not.toContain("sick leave");
    const wrong = await call("memory_get", { item_id: PAY, purpose: "marketing" });
    expect(wrong.isError).toBe(true);
  });

  it("memory_why_not: answered for the read made for payroll, refused as an unknown id without it; an unlisted purpose is refused, not a 400 for any purpose", async () => {
    const { call } = await world();
    const forPayroll = await call("memory_why_not", {
      item_id: PAY,
      query: "payroll run",
      purpose: "payroll",
    });
    expect(forPayroll.isError, forPayroll.text).toBe(false);
    expect(forPayroll.structured).toMatchObject({ answered: true, absent: false });
    const plain = await call("memory_why_not", { item_id: PAY, query: "payroll run" });
    const unknown = await call("memory_why_not", { item_id: id(999), query: "payroll run" });
    // Refused as unknown, word for word as an id never held.
    expect(plain.isError).toBe(true);
    expect(plain.text.replaceAll(PAY, "<id>")).toBe(unknown.text.replaceAll(id(999), "<id>"));
    const wrong = await call("memory_why_not", {
      item_id: PAY,
      query: "payroll run",
      purpose: "marketing",
    });
    expect(wrong.isError).toBe(true);
    expect(wrong.text).toMatch(/purpose/);
  });

  it("memory_guard: for payroll the pay note, plain and over candidates; an unlisted purpose is refused", async () => {
    const { call } = await world();
    const guarded = await call("memory_guard", { question: "payroll run", purpose: "payroll" });
    expect(guarded.isError, guarded.text).toBe(false);
    const ids = (guarded.structured.items as { item_id: string }[]).map((i) => i.item_id);
    expect(ids).toContain(PAY);
    expect(ids).not.toContain(HEALTH);
    const proposed = await call("memory_guard", {
      question: "payroll run",
      purpose: "payroll",
      candidates: [HEALTH, PAY, id(999)],
    });
    expect((proposed.structured.items as { item_id: string }[]).map((i) => i.item_id)).toEqual([
      PAY,
    ]);
    const plain = await call("memory_guard", { question: "payroll run" });
    expect((plain.structured.items as { item_id: string }[]).map((i) => i.item_id)).not.toContain(
      PAY,
    );
    const wrong = await call("memory_guard", { question: "payroll run", purpose: "marketing" });
    expect(wrong.isError).toBe(true);
  });

  // Card GV35's first review: no preset lists a purpose, so one guard made
  // for one failed every later memory_simulate with a named candidate.
  it("memory_simulate: a guard and a read made for a purpose are denied under a preset that lists none, and the report stands", async () => {
    const { call } = await world();
    await call("memory_guard", { question: "payroll run", purpose: "payroll" });
    await call("memory_read", { query: "payroll run", purpose: "payroll" });
    await call("memory_read", { query: "payroll run" });
    for (const candidate of ["strict", "medium", "permissive"]) {
      const r = await call("memory_simulate", { candidate });
      expect(r.isError, r.text).toBe(false);
      const { outcomes } = r.structured.candidate as {
        outcomes: { op: string; decision: string; reason: string; policy_id: string }[];
      };
      expect(outcomes.map((o) => [o.op, o.decision])).toEqual([
        ["read", "deny"],
        ["read", "deny"],
        ["read", "allow"],
      ]);
      expect(outcomes[0]?.policy_id).toBe("engram/read/clearance");
      expect(outcomes[0]?.reason).toContain(`policy preset.${candidate} lists no purposes`);
      expect((r.structured.changed as { step: number }[]).map((c) => c.step)).toEqual([0, 1]);
    }
    // Under the session's own policy the purpose is listed, and nothing changes.
    const own = await call("memory_simulate", {});
    expect(own.isError, own.text).toBe(false);
    expect(own.structured.changed).toEqual([]);
  });
});
