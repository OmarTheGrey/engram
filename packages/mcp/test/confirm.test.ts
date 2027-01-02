// Card TW8 on the MCP agent profile (ADR 0063 decision 5, ADR 0067), as card
// TW62 opens it: the twin_confirm tool. A guess becomes the person's
// statement by the person's act, which an agent under delegated authority
// makes for its person: the first call answers a plan naming the guess and
// its version and a confirm token; the second asks the person through the
// client (form elicitation) where the client declared it, then confirms,
// attested as delegated and named as the agent's act on that plan. A
// decline writes nothing; a client that cannot be asked does not stop it.
// Under confirmation.delegated off the plane refuses it
// (engram/confirm/delegated); under --authority model it is the content
// actor's, refused by its source.

import { readFileSync } from "node:fs";
import {
  CONFIRM_DELEGATED_ID,
  CONFIRM_SOURCE_ID,
  confirmationOf,
  type Policy,
  parsePolicy,
} from "@engram/core";
import { attestations } from "@engram/server";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { ElicitRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { describe, expect, it } from "vitest";
import { answerFields } from "../src/agent/kit.ts";
import { agentTools } from "../src/agent/profile.ts";
import { createMcpServer } from "../src/server.ts";
import { agentClient, agentWorkspace, DANA_X } from "./agent-helpers.ts";
import { NOW } from "./helpers.ts";

const TWIN = parsePolicy(
  readFileSync(new URL("../../pi-package/profiles/twin.yaml", import.meta.url), "utf8"),
  "twin.yaml",
);
const ON: Policy = { ...TWIN, confirmation: { delegated: "on" } };
const OFF: Policy = { ...TWIN, confirmation: { delegated: "off" } };
const FACT = { facet: "preferences", key: "updates", value: "written, weekly" };

/** A client that declares form elicitation and answers each question with `answer`. */
async function askingClient(
  ws: Awaited<ReturnType<typeof agentWorkspace>>,
  answer: "accept" | "decline" | "cancel" | "unticked" | null,
) {
  const [serverSide, clientSide] = InMemoryTransport.createLinkedPair();
  await createMcpServer({
    client: ws.client,
    actor: DANA_X,
    now: () => NOW,
    newId: ws.newId,
    tools: "agent",
  }).connect(serverSide);
  const asked: string[] = [];
  const mcp = new Client(
    { name: "confirm-test", version: "0" },
    answer === null ? {} : { capabilities: { elicitation: { form: {} } } },
  );
  if (answer !== null)
    mcp.setRequestHandler(ElicitRequestSchema, async (request) => {
      asked.push(String((request.params as { message?: string }).message));
      if (answer === "unticked") return { action: "accept", content: { confirm: false } };
      return answer === "accept"
        ? { action: "accept", content: { confirm: true } }
        : { action: answer };
    });
  await mcp.connect(clientSide);
  const call = async (name: string, args: Record<string, unknown>) => {
    const r = (await mcp.callTool({ name, arguments: args })) as {
      content: { text?: string }[];
      isError?: boolean;
      structuredContent?: Record<string, unknown>;
    };
    return {
      text: r.content.map((c) => c.text ?? "").join("\n"),
      isError: r.isError === true,
      structured: answerFields(r) ?? {},
    };
  };
  /** The two calls of a person act: its plan, then the act with the plan's token. */
  const act = async (name: string, args: Record<string, unknown>) => {
    const first = await call(name, args);
    if (first.structured.outcome !== "plan")
      return { ...first, plan: undefined as string | undefined };
    const done = await call(name, { ...args, confirm: first.structured.confirm });
    return { ...done, plan: String(first.structured.plan) };
  };
  return { call, act, asked };
}

const guessOf = (r: { structured: Record<string, unknown> }) => String(r.structured.item_id);
const nextOf = (text: string) => text.split(/\r?\n/).find((l) => l.startsWith("next: ")) ?? "";

describe("twin_confirm (card TW8, as card TW62 opens it)", () => {
  it("is in the twin toolset, on its route's side (authority), its route's and its check's", () => {
    const tool = agentTools({ toolsets: ["twin"] }).find((t) => t.name === "twin_confirm");
    expect([tool?.toolset, tool?.acts]).toEqual(["twin", "authority"]);
  });

  it("under delegation, confirms for the person on a plan naming the guess and its version, attested as delegated and named as the agent's act", async () => {
    for (const policy of [TWIN, ON]) {
      const ws = await agentWorkspace(policy);
      const { call, act } = await agentClient(ws);
      const guess = await call("twin_fact", FACT);
      expect(guess.isError, guess.text).toBe(false);
      const first = await call("twin_confirm", { item_id: guessOf(guess) });
      expect(first.structured.outcome).toBe("plan");
      expect(String(first.structured.plan)).toContain(`confirm guess ${guessOf(guess)} v1`);
      const r = await act("twin_confirm", { item_id: guessOf(guess) });
      expect(r.isError, r.text).toBe(false);
      expect(r.structured.confirmed).toBe("confirmed");
      const statement = (r.structured.item as { id: string }).id;
      expect(confirmationOf(ws.raw, statement)).toMatchObject({
        proposal_id: guessOf(guess),
        delegated: true,
        asked: null,
      });
      const event = r.structured.event as { id: string; reason: string };
      expect(event.reason).toContain(JSON.stringify(r.plan));
      expect(attestations(ws.raw).find((a) => a.event_id === event.id)?.method).toBe("delegated");
      // A token for another guess, or a spent one, confirms nothing.
      const spent = await call("twin_confirm", { item_id: guessOf(guess), confirm: "token-1" });
      expect(spent.isError).toBe(true);
    }
  });

  it("under confirmation.delegated off, is refused by the plane, with a next line naming no command", async () => {
    const ws = await agentWorkspace(OFF);
    const { call, act } = await agentClient(ws);
    const guess = await call("twin_fact", FACT);
    const r = await act("twin_confirm", { item_id: guessOf(guess) });
    expect(r.isError).toBe(true);
    expect(r.text).toContain(CONFIRM_DELEGATED_ID);
    expect(nextOf(r.text)).toContain("confirmation.delegated: off");
    expect(nextOf(r.text)).not.toMatch(/engram |--as|twin confirm|`/);
  });

  it("under --authority model, is refused by its source, with no plan", async () => {
    const ws = await agentWorkspace(TWIN);
    const { call } = await agentClient(ws, DANA_X, { authority: "model" });
    const guess = await call("twin_fact", FACT);
    const r = await call("twin_confirm", { item_id: guessOf(guess) });
    expect(r.isError).toBe(true);
    expect(r.text).toContain(CONFIRM_SOURCE_ID);
    expect(nextOf(r.text)).toContain("--authority model");
  });

  it("does not ask the person when the policy refuses the act anyway", async () => {
    const ws = await agentWorkspace(OFF);
    const { call, act, asked } = await askingClient(ws, "accept");
    const guess = await call("twin_fact", FACT);
    const r = await act("twin_confirm", { item_id: guessOf(guess) });
    expect(r.text).toContain(CONFIRM_DELEGATED_ID);
    expect(asked).toEqual([]);
  });

  it("asks the person through the client: accept confirms, recorded as asked and delegated", async () => {
    const ws = await agentWorkspace(TWIN);
    const { call, act, asked } = await askingClient(ws, "accept");
    const guess = await call("twin_fact", FACT);
    const r = await act("twin_confirm", { item_id: guessOf(guess) });
    expect(r.isError, r.text).toBe(false);
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain(guessOf(guess));
    expect(r.structured.confirmed).toBe("confirmed");
    const statement = (r.structured.item as { id: string }).id;
    expect(confirmationOf(ws.raw, statement)).toMatchObject({
      proposal_id: guessOf(guess),
      delegated: true,
      asked: "elicitation",
    });
    const event = r.structured.event as { id: string; reason: string };
    expect(event.reason).toContain("which the person accepted when the client asked them");
    expect(attestations(ws.raw).find((a) => a.event_id === event.id)?.method).toBe("delegated");
  });

  it("a decline, a dismissal or an unticked box writes nothing", async () => {
    for (const answer of ["decline", "cancel", "unticked"] as const) {
      const ws = await agentWorkspace(TWIN);
      const { call, act } = await askingClient(ws, answer);
      const guess = await call("twin_fact", FACT);
      const before = ws.workspace.plane.events().length;
      const r = await act("twin_confirm", { item_id: guessOf(guess) });
      expect(r.isError, answer).toBe(false);
      expect(r.structured.outcome, answer).toBe("declined");
      expect(ws.workspace.plane.events().length, answer).toBe(before);
    }
  });

  it("a client that cannot be asked confirms: delegated, not asked", async () => {
    const ws = await agentWorkspace(TWIN);
    const { call, act } = await askingClient(ws, null);
    const guess = await call("twin_fact", FACT);
    const r = await act("twin_confirm", { item_id: guessOf(guess) });
    expect(r.isError, r.text).toBe(false);
    const statement = (r.structured.item as { id: string }).id;
    expect(confirmationOf(ws.raw, statement)).toMatchObject({ delegated: true, asked: null });
  });
});
