// Card TW9 in pi: `/engram-interview` asks each question in pi's own input
// box (a scripted UI here) and writes the person's typed answers verbatim as
// their own facts, source user, through the workspace's plane, each decision
// mirrored into the session. The command is a command, not a tool: the
// model has no call that reaches it, so no tool call can supply an answer.
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { type Actor, INTERVIEW, type MemoryEvent } from "@engram/core";
import { openWorkspace } from "@engram/server";
import { afterAll, describe, expect, it } from "vitest";
import {
  INTERVIEW_COMMAND,
  INTERVIEW_WIDGET,
  registerInterview,
  runInterview,
} from "../../src/interview.ts";

const here = dirname(fileURLToPath(import.meta.url));
const packageRoot = join(here, "..", "..");
const TWIN = join(packageRoot, "profiles", "twin.yaml");
const NOW = "2026-12-05T12:00:00.000Z";
const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

// The session's actor, as the package's config builds it: no source of its own.
const DANA: Actor = { id: "person:dana", level: "person", memberships: ["person:dana"] };

function workspace() {
  const dir = mkdtempSync(join(tmpdir(), "engram-tw9-pi-"));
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
  let ids = 0;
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
    newId: () => `01990000-0000-7000-8000-${String(500_000 + ++ids).padStart(12, "0")}`,
  };
  return { ws, deps, mirrored };
}

/** A scripted pi UI: each dialog answers with the next scripted value; undefined is escape. */
function scriptedUi(answers: (string | undefined)[], hasUI = true) {
  const asked: { kind: "input" | "editor"; title: string }[] = [];
  const notes: string[] = [];
  const widgets: (string[] | undefined)[] = [];
  const next = async (kind: "input" | "editor", title: string) => {
    asked.push({ kind, title });
    return answers.shift();
  };
  const ui = {
    input: (title: string) => next("input", title),
    editor: (title: string) => next("editor", title),
    notify: (m: string) => {
      notes.push(m);
    },
    setWidget: (_key: string, content: string[] | undefined) => {
      widgets.push(content);
    },
  };
  return { ctx: { hasUI, ui } as never, asked, notes, widgets };
}

const writes = (mirrored: MemoryEvent[]) =>
  mirrored.filter((e) => e.op === "write" && e.decision === "allow");

describe("/engram-interview", () => {
  it("asks each question in pi's input box and writes each typed answer verbatim as the person's own", async () => {
    const { ws, deps, mirrored } = workspace();
    const role = INTERVIEW.questions[0];
    const skills = INTERVIEW.questions.find((q) => q.id === "skills");
    if (role === undefined || skills === undefined) throw new Error("script");
    const ui = scriptedUi(["  I own billing.  ", "", "", "TypeScript\n\nPostgres\n", undefined]);
    const state = await runInterview(deps, "", ui.ctx);
    // One question a dialog, in order: a one-line input, two skips, a list in the editor, then escape on the next list.
    expect(ui.asked.map((a) => a.kind)).toEqual(["input", "input", "input", "editor", "editor"]);
    expect(ui.asked[0]?.title).toContain(role.question);
    expect(ui.asked[3]?.title).toContain(skills.question);
    const written = writes(mirrored);
    expect(written.map((e) => e.item?.content)).toEqual([
      { facet: "identity", key: "role", value: "I own billing." },
      { facet: "expertise", key: "work_skills", value: ["TypeScript", "Postgres"] },
    ]);
    for (const e of written) {
      expect(e.item?.provenance.kind).toBe("user");
      expect(e.item?.status).toBe("active");
      expect(e.actor).toBe("person:dana");
    }
    // Every decision is mirrored: the reads that found the earlier answers, and each write.
    expect(mirrored.map((e) => e.op)).toEqual(["read", "read", "write", "read", "write"]);
    expect(mirrored).toEqual(ws.plane.events().filter((e) => mirrored.some((m) => m.id === e.id)));
    // The profile grows in the widget, and the finish line closes it.
    expect(ui.widgets.at(-1)?.[0]).toContain("2 of 13 answered");
    expect(state?.finish).toBe(
      "your twin now knows 2 things about you in 2 facets; nothing is shared until you grant it",
    );
    expect(ui.notes.at(-2)).toBe(state?.finish);
    // Card TW9's review: the finish ends with a grant line naming the item just written.
    const role0 = writes(mirrored)[0]?.item?.id as string;
    expect(ui.notes.at(-1)).toMatch(
      new RegExp(
        `^share your identity.role with a colleague at your terminal: engram grants ${role0} --add person:<colleague>,class=semantic,mode=read,expires=[^;]+; nothing is shared until you do$`,
      ),
    );
    ws.close();
  });

  it("goes back with /back and resumes at the first unanswered question on a second run", async () => {
    const { ws, deps, mirrored } = workspace();
    await runInterview(deps, "", scriptedUi(["a", "/back", "b", undefined]).ctx);
    const written = writes(mirrored);
    expect(written).toHaveLength(2);
    expect(written[1]?.item?.id).toBe(written[0]?.item?.id);
    expect(written[1]?.item?.version).toBe(2);
    const again = scriptedUi([undefined]);
    await runInterview(deps, "", again.ctx);
    expect(again.asked[0]?.title).toContain(INTERVIEW.questions[1]?.question as string);
    ws.close();
  });

  it("writes nothing and says why where pi has no dialog", async () => {
    const { ws, deps, mirrored } = workspace();
    const ui = scriptedUi(["never asked"], false);
    expect(await runInterview(deps, "", ui.ctx)).toBeUndefined();
    expect(ui.asked).toHaveLength(0);
    expect(mirrored).toHaveLength(0);
    expect(ui.notes[0]).toMatch(/engram twin interview in a terminal/);
    ws.close();
  });

  it("is registered as a command and as no tool, so no tool call can supply an answer", () => {
    const { ws, deps } = workspace();
    const commands: string[] = [];
    const tools: string[] = [];
    const pi = {
      registerCommand: (name: string) => {
        commands.push(name);
      },
      registerTool: (t: { name: string }) => {
        tools.push(t.name);
      },
    };
    registerInterview(pi as never, deps);
    expect(commands).toEqual([INTERVIEW_COMMAND]);
    expect(tools).toEqual([]);
    expect(INTERVIEW_WIDGET).toBe("engram-twin-interview");
    ws.close();
  });

  it("is named by the /twin-interview prompt template, which tells the model not to write answers itself", () => {
    const template = readFileSync(join(packageRoot, "prompts", "twin-interview.md"), "utf8");
    expect(template).toContain(`/${INTERVIEW_COMMAND}`);
    expect(template).toMatch(/guess/);
    expect(template).not.toMatch(/memory_write with/);
  });
});
