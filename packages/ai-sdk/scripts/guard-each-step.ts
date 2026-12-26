// A runnable, offline example of the guard before every model call (card
// GV35): node packages/ai-sdk/scripts/guard-each-step.ts
//
// The real AI SDK's generateText runs a two-step tool loop on a scripted
// model behind engramMemory's middleware, over a workspace held in memory:
// no key, no network, no file. It prints, for each model call, the guard made
// before it and the memory the model was shown. The model saves a fact in the
// first step, so the second step's guard shows it; eve's fact matches the same
// question and is never shown to dana's agent. The same loop then runs with a
// deadline of 0 ms: every guard is cut before it decides, the model is shown
// no memory, and nothing is read in its place.
// test/guard-each-step.test.ts holds what it prints.
import { pathToFileURL } from "node:url";
import { createFakeAdapter } from "@engram/adapters";
import { type Actor, loadPreset, type MemoryItem, migrate, openSqlite } from "@engram/core";
import { createEngramClient } from "@engram/sdk";
import { createApp, workspaceOf } from "@engram/server";
import { generateText, stepCountIs, wrapLanguageModel } from "ai";
import { engramMemory } from "../src/index.ts";
import { scriptedModel } from "../test/scripted.ts";

const NOW = "2026-12-25T12:00:00.000Z";
const QUESTION = "When are the platform deploys?";
const id = (n: number) => `01990000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const person = (name: string): Actor => ({
  id: `person:${name}`,
  level: "person",
  memberships: [`person:${name}`],
});

/** One person's own fact, as they would write it. */
const fact = (n: number, owner: Actor, content: string): MemoryItem => ({
  id: id(900 + n),
  class: "semantic",
  scope: owner.id,
  owner: owner.id,
  content,
  provenance: { kind: "user", ref: "seed", hash: `sha256:${"0".repeat(64)}`, actor: owner.id },
  confidence: 0.9,
  valid_from: "2026-12-01T00:00:00.000Z",
  valid_to: null,
  ttl: null,
  grants: [],
  version: 1,
  lineage: [],
  status: "active",
  store_ref: null,
  schema_version: 1,
});

/** The loop under one deadline, each line it says given to `say`. */
export async function guardEachStep(
  deadline_ms: number,
  say: (line: string) => void,
): Promise<void> {
  const db = openSqlite(":memory:");
  try {
    migrate(db);
    let events = 0;
    const workspace = workspaceOf({
      db,
      adapter: createFakeAdapter(),
      policy: loadPreset("medium"),
      newId: () => id(++events),
      // A clock that stands still, so what is printed never depends on the machine.
      timer: () => 0,
      // What engram serve --retrieval index does: the guard finds items by the
      // words they share with the question, not by the question as it stands.
      retrieval: { pipeline: "index" },
    });
    const [dana, eve] = [person("dana"), person("eve")];
    for (const [owner, item] of [
      [dana, fact(1, dana, "dana deploys the platform on fridays")],
      [eve, fact(2, eve, "eve deploys payroll on mondays")],
    ] as const)
      await workspace.plane.write({ ...owner, source: "user" }, item, NOW);
    const before = workspace.plane.events().length;

    const app = createApp(workspace, { port: 7313, now: () => NOW });
    let items = 500;
    const memory = engramMemory({
      client: createEngramClient({
        baseUrl: "http://127.0.0.1:7313",
        fetch: async (request) => app.fetch(request),
      }),
      actor: dana,
      namespace: ["person", "dana"],
      now: () => NOW,
      newId: () => id(++items),
      guard: { deadline_ms },
    });
    const model = scriptedModel([
      [
        {
          type: "tool-call",
          toolCallId: "save",
          toolName: "remember",
          input: JSON.stringify({ content: "dana deploys only with a second approval" }),
        },
      ],
      [{ type: "text", text: "On fridays, with a second approval." }],
    ]);
    const answer = await generateText({
      model: wrapLanguageModel({ model, middleware: memory.middleware }),
      tools: memory.tools,
      stopWhen: stepCountIs(3),
      prompt: QUESTION,
    });

    say(`deadline ${deadline_ms} ms, question ${JSON.stringify(QUESTION)}`);
    for (const [n, call] of model.calls.entries()) {
      const shown = call.prompt.find((m) => m.role === "system");
      say(
        shown === undefined
          ? `  model call ${n + 1}: no memory`
          : `  model call ${n + 1}: ${JSON.stringify(shown.providerOptions?.engram)}`,
      );
      for (const [, text] of String(shown?.content ?? "").matchAll(/<engram:item [^>]*>([^<]*)</g))
        say(`    shown: ${text?.trim()}`);
    }
    const made = workspace.plane.events().slice(before);
    for (const e of made) say(`  log: ${e.op} ${e.decision}: ${e.reason}`);
    say(`  the model's reply (scripted): ${answer.text}`);
  } finally {
    db.close();
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href)
  for (const deadline of [50, 0]) await guardEachStep(deadline, (line) => console.log(line));
