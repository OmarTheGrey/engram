// Card GV5 over MCP (plan rule 8): on a workspace built with the text index
// (engram serve or engram mcp --retrieval index), memory_guard finds its
// candidates by the plane's word match and names, per item, the question's
// words it holds (`matched`, from the item's term:<word> components); the
// tag carries the items as before, and a line names the text index and the
// words matched. Without the option memory_guard's answer has no `matched`. A word inside a longer word is no match under the index,
// as the card states.
import { loadPreset } from "@engram/core";
import { describe, expect, it } from "vitest";
import { fakeKeyProvider } from "../../core/test/fakes/key-provider.ts";
import { agentClient, agentWorkspace } from "./agent-helpers.ts";
import { FIXTURE } from "./helpers.ts";

type GuardItem = { item_id: string; score: number; matched?: string[] };

describe("memory_guard on the text index (card GV5)", () => {
  it("names each item's matched words, ranks by them, and keeps the tag as before", async () => {
    const ws = await agentWorkspace(undefined, { retrieval: "index" });
    const { call } = await agentClient(ws);
    const r = await call("memory_guard", { question: "When does the release freeze start?" });
    expect(r.isError, r.text).toBe(false);
    expect(r.text).toContain(FIXTURE[1]);
    const items = r.structured.items as GuardItem[];
    expect(items.length).toBeGreaterThan(0);
    // The freeze line holds two of the question's three words (start is not starts: no stemming).
    expect(items[0]?.matched).toEqual(["release", "freeze"]);
    for (const i of items) expect((i.matched ?? []).length).toBeGreaterThan(0);
    // The answer's text names the text index and the words matched (its review).
    expect(r.text).toContain("engram: matched by words on the text index: release, freeze");
    // The words are the model's own question's, never the item's content.
    for (const f of FIXTURE) expect(JSON.stringify(r.structured)).not.toContain(f);
  });

  // Card GV52 (card GV5's final review, point 4): a person scope's item
  // whose content is sealed is explained by the places of the question's
  // words (term#<n>), never a word; memory_guard reads each word back from
  // the model's own question.
  it("under shred names the matched words of a sealed item from its term#<n> components", async () => {
    const shred = { ...loadPreset("medium"), erasure: { mode: "shred" as const } };
    const ws = await agentWorkspace(shred, {
      retrieval: "index",
      keyProvider: fakeKeyProvider({ seed: "gv51" }),
    });
    const { call } = await agentClient(ws);
    const question = "When does the release freeze start?";
    const r = await call("memory_guard", { question });
    expect(r.isError, r.text).toBe(false);
    const items = r.structured.items as GuardItem[];
    expect(items[0]?.matched).toEqual(["release", "freeze"]);
    expect(r.text).toContain("engram: matched by words on the text index: release, freeze");
    // The explanation the log keeps names places, not words.
    const explained = await call("memory_explain", { read_id: r.structured.decision_id });
    const keys = Object.keys(
      (explained.structured.explanations as { score: { components: Record<string, number> } }[])[0]
        ?.score.components ?? {},
    ).filter((k) => k.startsWith("term"));
    expect(keys).toEqual(["term#1", "term#2"]);
  });

  // Card GV35's second review: card GV5 answered such a question with every
  // item in reach.
  it("a question of common words or symbols alone returns no item, decided and recorded", async () => {
    const ws = await agentWorkspace(undefined, { retrieval: "index" });
    const { call } = await agentClient(ws);
    for (const question of ["why?", "do it", "???"]) {
      const r = await call("memory_guard", { question });
      expect(r.isError, r.text).toBe(false);
      expect(r.structured).toMatchObject({ items: [], count: 0, complete: true, cut: null });
      expect(r.structured.decision_id).toEqual(expect.any(String));
      for (const f of FIXTURE) expect(r.text).not.toContain(f);
    }
  });

  it("a word inside a longer word is no match; without the option no item names matched words", async () => {
    const indexed = await agentWorkspace(undefined, { retrieval: "index" });
    const partial = await (await agentClient(indexed)).call("memory_guard", { question: "eleas" });
    expect(partial.isError, partial.text).toBe(false);
    expect(partial.structured.items).toEqual([]);
    const plain = await agentWorkspace();
    const r = await (await agentClient(plain)).call("memory_guard", { question: "release freeze" });
    expect(r.isError, r.text).toBe(false);
    const items = r.structured.items as GuardItem[];
    expect(items.length).toBeGreaterThan(0);
    for (const i of items) expect(i).not.toHaveProperty("matched");
    expect(r.text).not.toContain("matched by words");
  });
});
