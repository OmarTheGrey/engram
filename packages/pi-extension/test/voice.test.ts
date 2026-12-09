// Card TW19 in a real pi SDK session (layer 5): the voice tools, behind the
// extension's option `voice`, absent by default. Omar pastes five of his own
// work emails; the scripted model submits a profile from them
// (twin_voice_learn), which the plane holds as the model's candidate in his
// person scope; a sample the model made up is refused before the plane is
// called; the drafting prompt comes from the voice core checks again; and a
// draft is labelled with TW15's label and the style mark. Every event is
// mirrored as an engram.event entry. Without the option the extension lists
// its four tools as before. Synthetic samples only.
import type { ToolCall } from "@earendil-works/pi-ai";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { allEvents, loadPreset, VOICE_KEY } from "@engram/core";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { createEngramExtension } from "../src/index.ts";
import { AT, freshLog, type HarnessRun, OMAR, sessionEvents, startSession } from "./harness.ts";

const policy = loadPreset("medium");
const TOOLS = ["twin_voice_learn", "twin_voice_draft", "twin_voice_label"];
const call = (callId: string, name: string, args: ToolCall["arguments"]) => ({
  toolCall: { id: callId, name, arguments: args },
});

const SAMPLES = [
  "Hi Sam,\n\nThanks for the draft. I'll have the numbers to you by Thursday.\n\nThanks,\nOmar",
  "Hi Priya,\n\nShort one: the review moved to Monday. Shout if that clashes.\n\nThanks,\nOmar",
  "Hi Leo,\n\nAgreed. Let's keep the scope as it is and look again in January.\n\nThanks,\nOmar",
  "Hi all,\n\nQuick note on the rota: I'm out on Friday, so Sam has the queue.\n\nThanks,\nOmar",
  "Hi Mo,\n\nGood catch. I've fixed the table and left the rest alone.\n\nThanks,\nOmar",
].map((text, i) => ({ id: `s${i + 1}`, text }));
const VOICE = {
  greetings: { team: "Hi {first}," },
  sign_off: "Thanks,\nOmar",
  length: "short",
  habits: ["Keeps emails short, two or three sentences at most."],
  exemplars: [{ text: "I'll have the numbers to you by Thursday.", sample: "s1" }],
};

const SCRIPT = [
  call("call-1", "twin_voice_learn", {
    voice: VOICE,
    samples: [...SAMPLES.slice(0, 4), { id: "s5", text: "Hi team, I made this one up myself." }],
  }),
  call("call-2", "twin_voice_learn", { voice: VOICE, samples: SAMPLES }),
  call("call-3", "twin_voice_draft", {
    intent: "say the numbers come on Thursday",
    audience: "team",
  }),
  call("call-4", "twin_voice_label", {
    draft: "Hi Sam,\n\nThe numbers will be with you on Thursday.\n\nThanks,\nOmar",
    audience: "person:sam",
  }),
  { text: "done" },
];

let run: HarnessRun;
let log: ReturnType<typeof freshLog>;

beforeAll(async () => {
  log = freshLog();
  const extension = createEngramExtension({
    ...log,
    policy,
    actor: OMAR,
    now: () => AT,
    recall: false,
    voice: true,
  });
  run = await startSession(extension, SCRIPT, TOOLS);
  await run.session.prompt(
    `Learn how I write from these five emails of mine:\n\n${SAMPLES.map((s) => s.text).join("\n\n---\n\n")}`,
  );
});

afterAll(() => run?.session.dispose());

const resultOf = (callId: string) => {
  for (const e of run.sessionManager.getEntries())
    if (e.type === "message" && e.message.role === "toolResult" && e.message.toolCallId === callId)
      return e.message as unknown as {
        content: { text: string }[];
        isError: boolean;
        details: Record<string, unknown>;
      };
  throw new Error(`no tool result for ${callId}`);
};

describe("the voice tools in a pi session (card TW19)", () => {
  test("a sample that is not the user's own words is refused before the plane is called", () => {
    const r = resultOf("call-1");
    expect(r.isError).toBe(true);
    expect(r.content[0]?.text).toContain("samples s5 are not the user's own words");
    expect(r.details.refused).toBe("samples_not_given");
  });

  test("the learner's profile is the model's candidate in the person scope, its event mirrored", () => {
    const r = resultOf("call-2");
    expect(r.isError).toBe(false);
    expect(r.details).toMatchObject({ status: "candidate" });
    const written = allEvents(log.db).find((e) => e.id === r.details.event_id);
    expect(written).toMatchObject({ op: "write", decision: "allow", scope_to: "person:omar" });
    expect(written?.item?.provenance.kind).toBe("model");
    expect((written?.item?.content as { key: string } | undefined)?.key).toBe(VOICE_KEY);
    const mirrored = sessionEvents(run.sessionManager) as { id: string }[];
    expect(mirrored.map((e) => e.id)).toContain(r.details.event_id);
  });

  test("the drafting prompt asks for no tools and carries the voice", () => {
    const r = resultOf("call-3");
    expect(r.isError).toBe(false);
    expect(r.content[0]?.text).toContain("no tools");
    expect(r.content[0]?.text).toContain("greeting: Hi {first},");
    expect(r.details.standing).toBe("guessed");
  });

  test("the draft is labelled with TW15's label, its stamp naming the session's model and the style mark", () => {
    const r = resultOf("call-4");
    expect(r.isError).toBe(false);
    expect(r.content[0]?.text.split("\n")[0]).toBe(
      "An AI twin of omar drafted this on omar's behalf. omar has not reviewed it.",
    );
    expect(r.details.stamp).toMatchObject({
      generated: true,
      audience: "person:sam",
      labelled: true,
      style: { measured: true },
    });
  });
});

describe("the option is absent by default (card TW19's guard)", () => {
  test("without voice, the extension registers its four tools as before", () => {
    const names: string[] = [];
    const pi = new Proxy(
      {},
      {
        get: (_t, key) =>
          key === "registerTool"
            ? (tool: { name: string }) => names.push(tool.name)
            : () => undefined,
      },
    ) as unknown as ExtensionAPI;
    createEngramExtension({ ...freshLog(), policy, actor: OMAR })(pi);
    expect(names.sort()).toEqual([
      "memory_explain",
      "memory_read",
      "memory_simulate",
      "memory_write",
    ]);
  });
});
