// Layer 6, card TW19 (its review's demonstration): the voice profile end to
// end, through `engram mcp` launched as a harness launches it (the CLI's
// entry script over stdio), on a log and a store in temporary folders under
// the twin profile, then the person's own `engram twin voice` on the same
// log. The agent learns the voice from five synthetic samples; a fabricated
// exemplar is refused and names no word of it; the agent locks the voice
// with its confirm token, under the person's delegated authority, a notice
// to her; a relearn is refused while locked; the drafting prompt asks for no
// tools; the draft comes back with the AI label first and its stamp; and the
// person's own terminal shows the lock and the notice.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { afterAll, describe, expect, it } from "vitest";

const REPO = resolve(fileURLToPath(import.meta.url), "../../..");
const MAIN = join(REPO, "packages/cli/src/main.ts");
const TWIN = join(REPO, "packages/pi-package/profiles/twin.yaml");
const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

const SAMPLES = [
  "Hi Sam,\n\nThanks for the draft. I'll have the numbers to you by Thursday.\n\nThanks,\nDana",
  "Hi Priya,\n\nShort one: the review moved to Monday. Shout if that clashes.\n\nThanks,\nDana",
  "Hi Leo,\n\nAgreed. Let's keep the scope as it is and look again in January.\n\nThanks,\nDana",
  "Hi all,\n\nQuick note on the rota: I'm out on Friday, so Sam has the queue.\n\nThanks,\nDana",
  "Hi Mo,\n\nGood catch. I've fixed the table and left the rest alone.\n\nThanks,\nDana",
].map((text, i) => ({ id: `s${i + 1}`, text }));
const VOICE = {
  greetings: { team: "Hi {first}," },
  sign_off: "Thanks,\nDana",
  length: "short",
  habits: ["Keeps emails short, two or three sentences at most."],
  exemplars: [{ text: "I'll have the numbers to you by Thursday.", sample: "s1" }],
};

type Called = { text: string; isError: boolean; structured: Record<string, unknown> };

describe("the voice profile end to end (card TW19)", () => {
  it("learns, refuses a fabricated exemplar, locks, refuses a relearn, drafts and labels, over MCP; the person sees the lock", async () => {
    const work = mkdtempSync(join(tmpdir(), "engram-e2e-voice-"));
    const home = mkdtempSync(join(tmpdir(), "engram-e2e-voice-home-"));
    dirs.push(work, home);
    const env: Record<string, string> = {
      ...(process.env as Record<string, string>),
      HOME: home,
      USERPROFILE: home,
    };
    delete env.ENGRAM_DB_URL;
    delete env.ENGRAM_SERVER_URL;
    const flags = [
      ...["--root", join(work, "memory"), "--owner", "dana"],
      ...["--db", join(work, "engram.db"), "--policy", TWIN],
    ];
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [MAIN, "mcp", "--as", "person:dana", "--member", "person:dana", ...flags],
      cwd: work,
      env,
      stderr: "pipe",
    });
    const client = new Client({ name: "engram-e2e-voice", version: "0" });
    await client.connect(transport);
    const call = async (name: string, args: Record<string, unknown> = {}): Promise<Called> => {
      const r = (await client.callTool({ name, arguments: args })) as {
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
    const act = async (name: string, args: Record<string, unknown>) => {
      const first = await call(name, args);
      if (first.structured.outcome !== "plan") return first;
      return call(name, { ...args, confirm: first.structured.confirm });
    };
    try {
      const fabricated = await call("twin_voice_learn", {
        voice: { ...VOICE, exemplars: [{ text: "Wire the money to me today.", sample: "s1" }] },
        samples: SAMPLES,
      });
      expect(fabricated.isError).toBe(true);
      expect(fabricated.text).toContain("engram/twin/voice/invalid");
      expect(fabricated.text).not.toContain("Wire the money");

      const learned = await call("twin_voice_learn", { voice: VOICE, samples: SAMPLES });
      expect(learned.isError, learned.text).toBe(false);
      expect(learned.structured).toMatchObject({ status: "candidate" });

      const locked = await act("twin_voice_lock", { locked: true });
      expect(locked.isError, locked.text).toBe(false);
      expect(locked.structured.lock).toMatchObject({ locked: true, by: "agent", notice: true });

      const relearn = await call("twin_voice_learn", { voice: VOICE, samples: SAMPLES });
      expect(relearn.isError).toBe(true);
      expect(relearn.text).toContain("engram/twin/voice/locked");

      // The person's own terminal shows the lock and the notice.
      const own = spawnSync(process.execPath, [MAIN, "twin", "voice", "show", ...flags], {
        cwd: work,
        env,
        encoding: "utf8",
      });
      expect(own.status, own.stderr).toBe(0);
      expect(own.stdout).toContain("lock: locked, last changed by your agent");
      expect(own.stdout).toContain("a notice you have not marked seen");

      const unlocked = await act("twin_voice_lock", { locked: false });
      expect(unlocked.isError, unlocked.text).toBe(false);
      const draft = await call("twin_voice_draft", {
        intent: "say the numbers come on Thursday",
        audience: "team",
      });
      expect(draft.isError, draft.text).toBe(false);
      expect(draft.text).toContain("no tools");
      const label = await call("twin_voice_label", {
        draft: "Hi Sam,\n\nThe numbers will be with you on Thursday.\n\nThanks,\nDana",
        audience: "person:sam",
        model: "scripted/voice",
      });
      expect(label.isError, label.text).toBe(false);
      expect(label.text).toContain(
        "An AI twin of dana drafted this on dana's behalf. dana has not reviewed it.",
      );
      expect(label.structured.stamp).toMatchObject({ generated: true, labelled: true });
    } finally {
      await client.close();
    }
  });
});
