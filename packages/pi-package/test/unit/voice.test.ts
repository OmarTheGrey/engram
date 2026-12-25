// Card TW19 in pi: `/engram-voice`, the person's own voice acts, a command
// the model has no call to reach. Dana's agent learned a voice (the twin's
// guess); she shows it, locks it, finds it is not relearned, unlocks it and
// confirms the learned voice as her own through card TW8's confirmation,
// every decision mirrored. The prompt templates prompts/twin-voice.md and
// prompts/twin-draft.md carry core's learner and drafting text word for
// word, so pi and the MCP prompts show a model the same words.
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  type Actor,
  type MemoryEvent,
  VOICE_DRAFT_SYSTEM,
  VOICE_LEARN_INSTRUCTIONS,
  VOICE_LOCKED_ID,
  writeVoice,
} from "@engram/core";
import { openWorkspace } from "@engram/server";
import { afterAll, describe, expect, it } from "vitest";
import { packageConfig } from "../../src/config.ts";
import { registerVoice, runVoice, VOICE_COMMAND } from "../../src/voice.ts";

const here = dirname(fileURLToPath(import.meta.url));
const packageRoot = join(here, "..", "..");
const TWIN = join(packageRoot, "profiles", "twin.yaml");
const NOW = "2026-12-09T12:00:00.000Z";
const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

const DANA: Actor = { id: "person:dana", level: "person", memberships: ["person:dana"] };
const SAMPLES = [
  "Hi Sam,\n\nThanks for the draft. I'll have the numbers to you by Thursday.\n\nThanks,\nDana",
  "Hi Priya,\n\nShort one: the review moved to Monday. Shout if that clashes.\n\nThanks,\nDana",
  "Hi Leo,\n\nAgreed. Let's keep the scope as it is and look again in January.\n\nThanks,\nDana",
  "Hi all,\n\nQuick note on the rota: I'm out on Friday, so Sam has the queue.\n\nThanks,\nDana",
  "Hi Mo,\n\nGood catch. I've fixed the table and left the rest alone.\n\nThanks,\nDana",
].map((text, i) => ({ id: `s${i + 1}`, text }));
const VOICE = { habits: ["Keeps emails short, two or three sentences at most."] };

function workspace() {
  const dir = mkdtempSync(join(tmpdir(), "engram-tw19-pi-"));
  dirs.push(dir);
  let n = 0;
  const ws = openWorkspace({
    cwd: dir,
    home: dir,
    env: {},
    newId: () => `01990000-0000-7000-8000-${String(++n).padStart(12, "0")}`,
    requireStore: true,
    root: join(dir, "memory"),
    owner: "dana",
    policy: TWIN,
    db: ":memory:",
  });
  const { db } = ws.open();
  const mirrored: MemoryEvent[] = [];
  const deps = {
    // Mirroring seeks the events after the head (card GV35's first review):
    // no command reads the whole log.
    plane: {
      ...ws.plane,
      events: (): never => {
        throw new Error("the whole log was read");
      },
    },
    db,
    actor: DANA,
    mirror: (e: MemoryEvent) => mirrored.push(e),
    now: () => NOW,
  };
  return { ws, deps, mirrored };
}

const ui = () => {
  const said: string[] = [];
  return { said, ctx: { ui: { notify: (m: string) => said.push(m) } } as never };
};

describe("/engram-voice (card TW19)", () => {
  it("is a command the person runs: shows, locks, unlocks and confirms the learned voice, each mirrored", async () => {
    const { ws, deps, mirrored } = workspace();
    const learned = await writeVoice(
      ws.deps,
      { ...DANA, source: "model" },
      { voice: VOICE, samples: SAMPLES },
      NOW,
    );
    expect(learned.item?.status).toBe("candidate");
    const { ctx } = ui();

    expect(await runVoice(deps, "", ctx)).toContain("a guess your agent learned");
    expect(await runVoice(deps, "lock", ctx)).toContain("allow: locked person:dana's voice");
    const relearn = await writeVoice(
      ws.deps,
      { ...DANA, source: "model" },
      { voice: VOICE, samples: SAMPLES },
      NOW,
    );
    expect(relearn.event?.policy_id).toBe(VOICE_LOCKED_ID);
    expect(await runVoice(deps, "unlock", ctx)).toContain("allow: unlocked");
    expect(await runVoice(deps, "seen", ctx)).toContain("No change of your agent's");

    const confirmed = await runVoice(deps, "confirm", ctx);
    expect(confirmed).not.toContain("denied");
    expect(await runVoice(deps, "show", ctx)).toContain(", your own;");
    expect(mirrored.some((e) => e.policy_id === "engram/twin/voice/lock")).toBe(true);
    expect(await runVoice(deps, "teach", ctx)).toContain(
      "takes show, lock, unlock, seen or confirm",
    );
  });

  it("registers /engram-voice as a command, never a tool", () => {
    const commands: string[] = [];
    registerVoice(
      { registerCommand: (name: string) => commands.push(name) } as never,
      workspace().deps,
    );
    expect(commands).toEqual([VOICE_COMMAND]);
  });

  it("turns the extension's voice tools on only under ENGRAM_VOICE=on", () => {
    expect(packageConfig({}, "/w", "dana").voice).toBeUndefined();
    expect(packageConfig({ ENGRAM_VOICE: "on" }, "/w", "dana").voice).toBe(true);
  });
});

describe("the prompt templates (card TW19)", () => {
  const read = (name: string) => readFileSync(join(packageRoot, "prompts", name), "utf8");
  it("twin-voice.md is core's learner word for word, then the tool to call", () => {
    const text = read("twin-voice.md");
    expect(text).toContain(VOICE_LEARN_INSTRUCTIONS);
    expect(text).toContain("twin_voice_learn");
    expect(text).not.toMatch(/[–—]/);
  });
  it("twin-draft.md is core's drafting instructions word for word, then the label", () => {
    const text = read("twin-draft.md");
    expect(text).toContain(VOICE_DRAFT_SYSTEM);
    expect(text).toContain("twin_voice_draft");
    expect(text).toContain("twin_voice_label");
    expect(text).toContain("$@");
    expect(text).not.toMatch(/[–—]/);
  });
});
