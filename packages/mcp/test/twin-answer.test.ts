// Card TW17 over MCP (its review's findings 2, 7 and 8): twin_answer_evidence
// and twin_answer on the agent profile's twin toolset, through an MCP client,
// as dana's agent answering sam's ask of her twin. The evidence lists the
// unanswered asks with no read_id; with one it gives the contract and the
// evidence, content in the text and only ids and rules in structured
// content. An answer's text is the one to give, label first; its structured
// content is the decision, the label, the stamp and the check, never prose.
// A check records nothing; a held record gives nothing and names only what
// works today; an ask that is not dana's to answer is unknown with and
// without a check, its next line naming twin_disclosures; a second answer is
// denied. twin_disclosures then shows what the twin said, inside the memory
// tag under its label, and the answer's ids in structured content.
import { type Actor, loadPreset, type Policy, twinEvidence } from "@engram/core";
import { describe, expect, it } from "vitest";
import { agentTools } from "../src/agent/profile.ts";
import { agentClient, agentWorkspace } from "./agent-helpers.ts";
import { id, NOW } from "./helpers.ts";

const SAM: Actor = {
  id: "person:sam",
  level: "person",
  memberships: ["person:sam", "team:x", "org"],
};
const QUESTION = "When does the team ship?";
const TEAM_ITEM = id(103);

/** Sam asks dana's twin; dana's agent's MCP session. */
async function asked(policy?: Policy) {
  const ws = await agentWorkspace(policy);
  const ask = await twinEvidence(ws.workspace.plane, SAM, "person:dana", QUESTION, NOW);
  expect(ask.evidence.items.map((i) => i.item_id)).toEqual([TEAM_ITEM]);
  const client = await agentClient(ws);
  return { ws, readId: ask.evidence.read_id, ...client };
}

const nextOf = (text: string) => text.split("\n").find((l) => l.startsWith("next: ")) ?? "";
const CITED = `Dana's twin: according to the team's note, the team ships on Thursdays [${TEAM_ITEM}].`;

describe("twin_answer_evidence and twin_answer over MCP (card TW17)", () => {
  it("are the twin toolset's: the evidence read-only, the answer a write", () => {
    const tools = agentTools();
    expect(tools.find((t) => t.name === "twin_answer_evidence")?.annotations.readOnlyHint).toBe(
      true,
    );
    expect(tools.find((t) => t.name === "twin_answer")?.annotations.readOnlyHint).toBe(false);
    for (const name of ["twin_answer_evidence", "twin_answer"])
      expect(tools.find((t) => t.name === name)?.toolset).toBe("twin");
  });

  it("lists the unanswered asks with no read_id, and gives an ask's contract and evidence with one", async () => {
    const { call, readId } = await asked();
    const listed = await call("twin_answer_evidence", {});
    expect(listed.isError).toBe(false);
    expect(listed.text).toContain(readId);
    expect(listed.text).toContain("person:sam");
    expect(listed.structured.asks).toEqual([
      expect.objectContaining({ read_id: readId, asker: SAM.id, item_count: 1 }),
    ]);
    const shown = await call("twin_answer_evidence", { read_id: readId, question: QUESTION });
    expect(shown.isError).toBe(false);
    expect(shown.text).toContain("The answer contract:");
    expect(shown.text).toContain("The team ships on Thursdays.");
    expect(shown.text).toContain(QUESTION);
    expect(shown.structured).toMatchObject({ answered: true, read_id: readId, asker: SAM.id });
    expect(JSON.stringify(shown.structured)).not.toContain("Thursdays");
  });

  it("answers cited prose: the text to give with its label, the decision and the stamp in structured content", async () => {
    const { call, readId } = await asked();
    const r = await call("twin_answer", {
      read_id: readId,
      answer: CITED,
      gaps: ["Dana's salary review is in March"],
      model: "anthropic/claude-sonnet",
    });
    expect(r.isError).toBe(false);
    expect(r.text).toContain("The text to give, exactly:");
    expect(r.text).toContain(
      "An AI twin of dana wrote this from what dana shared with you. dana has not reviewed it.",
    );
    expect(r.text).not.toContain("salary");
    // The rule is in the plane's line, and the text to give ends the answer: what follows it
    // would be given to the colleague with it.
    expect(r.text.split("\n")[0]).toContain(`(${r.structured.policy_id})`);
    expect(r.text.split("The text to give, exactly:\n")[1]).toMatch(
      new RegExp(`^An AI twin of dana [^]*\\[${TEAM_ITEM}\\] dana's own words$`),
    );
    expect(r.structured).toMatchObject({
      outcome: "answered",
      released: true,
      decision: "allow",
      path: "answer",
      label:
        "An AI twin of dana wrote this from what dana shared with you. dana has not reviewed it.",
      stamp: { read_id: readId, cited_item_ids: [TEAM_ITEM], model: "anthropic/claude-sonnet" },
      check: { outcome: "answer", cited_item_ids: [TEAM_ITEM], dropped: { gaps: 1, conflicts: 0 } },
    });
    expect(JSON.stringify(r.structured)).not.toContain("Thursdays");
    // One answer per ask: a second is denied, naming the first.
    const again = await call("twin_answer", { read_id: readId, answer: CITED, model: "m/x" });
    expect(again.isError).toBe(true);
    expect(again.structured).toMatchObject({
      outcome: "deny",
      policy_id: "engram/twin/answer/answered",
    });
    expect(again.text).toContain(String(r.structured.item_id));
    // Superseding it by its id is answered again.
    const next = await call("twin_answer", {
      read_id: readId,
      answer: CITED,
      model: "m/x",
      supersedes: String(r.structured.item_id),
    });
    expect(next.structured.outcome).toBe("answered");
  });

  it("a check decides and renders and records nothing", async () => {
    const { call, readId, ws } = await asked();
    const before = ws.workspace.plane.events().length;
    const r = await call("twin_answer", {
      read_id: readId,
      answer: CITED,
      model: "m/x",
      check: true,
    });
    expect(r.isError).toBe(false);
    expect(r.structured).toMatchObject({ outcome: "checked", released: false, item_id: null });
    expect(r.text).toContain("checked, nothing recorded");
    expect(ws.workspace.plane.events()).toHaveLength(before);
  });

  it("gives the one refusal for prose that cites nothing", async () => {
    const { call, readId } = await asked();
    const r = await call("twin_answer", {
      read_id: readId,
      answer: "Dana's twin thinks the team will ship early.",
      model: "m/x",
    });
    expect(r.isError).toBe(false);
    expect(r.structured).toMatchObject({ outcome: "refused", released: true, path: "refusal" });
    expect(r.text).toContain("An AI system sent this reply about dana.");
    expect(r.text).not.toContain("early");
  });

  it("answers an ask that is not dana's alike, with and without a check, pointing at twin_disclosures", async () => {
    const { call } = await asked();
    const missing = id(999);
    const plain = await call("twin_answer", { read_id: missing, answer: CITED, model: "m/x" });
    const checked = await call("twin_answer", {
      read_id: missing,
      answer: CITED,
      model: "m/x",
      check: true,
    });
    for (const r of [plain, checked]) {
      expect(r.isError).toBe(true);
      expect(r.structured.outcome).toBe("unknown");
      expect(nextOf(r.text)).toContain("twin_disclosures");
      expect(nextOf(r.text)).not.toContain("memory_read");
    }
    const evidence = await call("twin_answer_evidence", { read_id: missing });
    expect(evidence.isError).toBe(true);
    expect(evidence.structured.outcome).toBe("unknown");
    expect(nextOf(evidence.text)).toContain("twin_disclosures");
  });

  it("gives nothing when the gate holds the record, and names only what works today", async () => {
    const medium = loadPreset("medium");
    const review: Policy = {
      ...medium,
      write: medium.write.map((w) => (w.scope === "person" ? { ...w, requires_review: true } : w)),
    };
    const { call, readId } = await asked(review);
    const r = await call("twin_answer", { read_id: readId, answer: CITED, model: "m/x" });
    expect(r.isError).toBe(true);
    expect(r.structured).toMatchObject({ outcome: "hold", released: false });
    expect(r.text).not.toContain("Thursdays");
    expect(nextOf(r.text)).not.toContain("memory_approve");
    expect(nextOf(r.text)).toContain("not given");
  });

  it("twin_disclosures shows what the twin said, as data under its label, and the answer's ids", async () => {
    const { call, readId } = await asked();
    const answered = await call("twin_answer", { read_id: readId, answer: CITED, model: "m/x" });
    const r = await call("twin_disclosures", {});
    expect(r.isError).toBe(false);
    expect(r.text).toContain("An AI twin of dana wrote this from what dana shared with you.");
    expect(r.text).toContain(`answer:${answered.structured.item_id}`);
    const entries = r.structured.entries as { kind: string; answer?: unknown }[];
    const answer = entries.find((e) => e.kind === "answer");
    expect(answer?.answer).toEqual({
      item_id: answered.structured.item_id,
      path: "answer",
      model: "m/x",
      cited_item_ids: [TEAM_ITEM],
      replaces: null,
    });
    expect(JSON.stringify(r.structured)).not.toContain("Thursdays");
  });
});
