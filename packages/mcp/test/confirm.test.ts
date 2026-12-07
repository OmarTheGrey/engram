// Card TW8 on the MCP agent profile (ADR 0063 decision 5, ADR XXXX): the
// twin_confirm tool. A guess becomes the person's statement only by the
// person's own act. Under delegated authority the tool's call reaches the
// plane as the person with the delegation stated, attested as delegated, and
// is refused (engram/confirm/delegated); under --authority model it is the
// content actor's, refused by its source. Either refusal ends with a next
// line that leaves it to the person and names no command. A confirm token is
// never the act. Under confirmation.delegated on, the tool asks the person
// through the client (form elicitation) where the client declared it: an
// accept confirms, recorded as asked and delegated; a decline writes nothing;
// a client that cannot be asked confirms as the option allows, recorded as
// delegated and not asked.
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
import { agentTools } from "../src/agent/profile.ts";
import { createMcpServer } from "../src/server.ts";
import { agentClient, agentWorkspace, DANA_X } from "./agent-helpers.ts";
import { NOW } from "./helpers.ts";

const TWIN = parsePolicy(
  readFileSync(new URL("../../pi-package/profiles/twin.yaml", import.meta.url), "utf8"),
  "twin.yaml",
);
const ON: Policy = { ...TWIN, confirmation: { delegated: "on" } };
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
      structured: r.structuredContent ?? {},
    };
  };
  return { call, asked };
}

const guessOf = (r: { structured: Record<string, unknown> }) => String(r.structured.item_id);
const nextOf = (text: string) => text.split(/\r?\n/).find((l) => l.startsWith("next: ")) ?? "";

describe("twin_confirm (card TW8)", () => {
  it("is in the twin toolset, on its route's side (authority), its route's and its check's", () => {
    const tool = agentTools({ toolsets: ["twin"] }).find((t) => t.name === "twin_confirm");
    expect([tool?.toolset, tool?.acts]).toEqual(["twin", "authority"]);
  });

  it("under delegation, is refused as a delegated act, attested as delegated, with a next line naming no command; a confirm token changes nothing", async () => {
    const ws = await agentWorkspace(TWIN);
    const { call } = await agentClient(ws);
    const guess = await call("twin_fact", FACT);
    expect(guess.isError, guess.text).toBe(false);
    const before = ws.workspace.plane.events().length;
    const r = await call("twin_confirm", { item_id: guessOf(guess) });
    expect(r.isError).toBe(true);
    expect(r.text).toContain(CONFIRM_DELEGATED_ID);
    const next = nextOf(r.text);
    expect(next).toContain("only your person states a guess as their own");
    // No way round handed to an agent with a shell (card TW1's review).
    expect(next).not.toMatch(/engram |--as|twin confirm|`/);
    expect(r.text).not.toContain("engram twin confirm");
    const events = ws.workspace.plane.events().slice(before);
    expect(events.map((e) => [e.op, e.decision, e.policy_id])).toEqual([
      ["write", "deny", CONFIRM_DELEGATED_ID],
    ]);
    expect(attestations(ws.raw).find((a) => a.event_id === events[0]?.id)?.method).toBe(
      "delegated",
    );
    // A confirm token is the session's own: never the person's act.
    const tokened = await call("twin_confirm", { item_id: guessOf(guess), confirm: "token-1" });
    expect(tokened.isError).toBe(true);
    expect(tokened.text).toContain(CONFIRM_DELEGATED_ID);
    expect(
      ws.workspace.plane
        .events()
        .filter((e) => e.decision === "allow" && e.reason.includes("a confirmation (card TW8")),
    ).toEqual([]);
  });

  it("under --authority model, is refused by its source", async () => {
    const ws = await agentWorkspace(TWIN);
    const { call } = await agentClient(ws, DANA_X, { authority: "model" });
    const guess = await call("twin_fact", FACT);
    const r = await call("twin_confirm", { item_id: guessOf(guess) });
    expect(r.isError).toBe(true);
    expect(r.text).toContain(CONFIRM_SOURCE_ID);
    expect(nextOf(r.text)).toContain("only your person states a guess as their own");
  });

  it("does not ask the person when the policy refuses the act anyway: an answer would not count", async () => {
    const ws = await agentWorkspace(TWIN);
    const { call, asked } = await askingClient(ws, "accept");
    const guess = await call("twin_fact", FACT);
    const r = await call("twin_confirm", { item_id: guessOf(guess) });
    expect(r.text).toContain(CONFIRM_DELEGATED_ID);
    expect(asked).toEqual([]);
  });

  it("under confirmation.delegated on, asks the person through the client: accept confirms, recorded as asked and delegated", async () => {
    const ws = await agentWorkspace(ON);
    const { call, asked } = await askingClient(ws, "accept");
    const guess = await call("twin_fact", FACT);
    const r = await call("twin_confirm", { item_id: guessOf(guess) });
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
    const event = r.structured.event as { id: string };
    expect(attestations(ws.raw).find((a) => a.event_id === event.id)?.method).toBe("delegated");
  });

  it("under the option, a decline, a dismissal or an unticked box writes nothing", async () => {
    for (const answer of ["decline", "cancel", "unticked"] as const) {
      const ws = await agentWorkspace(ON);
      const { call } = await askingClient(ws, answer);
      const guess = await call("twin_fact", FACT);
      const before = ws.workspace.plane.events().length;
      const r = await call("twin_confirm", { item_id: guessOf(guess) });
      expect(r.isError, answer).toBe(false);
      expect(r.structured.outcome, answer).toBe("declined");
      expect(ws.workspace.plane.events().length, answer).toBe(before);
    }
  });

  it("under the option, a client that cannot be asked confirms as the option allows: delegated, not asked", async () => {
    const ws = await agentWorkspace(ON);
    const { call } = await askingClient(ws, null);
    const guess = await call("twin_fact", FACT);
    const r = await call("twin_confirm", { item_id: guessOf(guess) });
    expect(r.isError, r.text).toBe(false);
    const statement = (r.structured.item as { id: string }).id;
    expect(confirmationOf(ws.raw, statement)).toMatchObject({ delegated: true, asked: null });
  });
});
