// A call refused for want of time is recorded at the server the hook names,
// with the store roots it guards among its flags (card GV59c): the roots are
// what it guards, not a workspace's, and a named server used to refuse them.
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { listen, openWorkspace } from "@engram/server";
import { afterAll, expect, it } from "vitest";
import { unrecordedText } from "../src/hook-notes.ts";
import { uuidv7 } from "../src/uuid.ts";
import { cli, logEvents } from "./helpers.ts";

const dir = mkdtempSync(join(tmpdir(), "engram-hook-late-"));
afterAll(() => rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));

it.each(["claude-code", "codex"])(
  "%s: recorded at the server, and no line left for doctor",
  async (harness) => {
    const at = join(dir, harness);
    const home = join(at, "home");
    mkdirSync(home, { recursive: true });
    const db = join(at, "e.db");
    const now = () => new Date().toISOString();
    const workspace = openWorkspace({ db, cwd: at, home, env: {}, newId: uuidv7 });
    workspace.open();
    const server = await listen(workspace, {
      port: 0,
      auth: { insecureLoopback: true },
      now,
      ui: null,
    });
    try {
      const stdin = new PassThrough();
      stdin.end(JSON.stringify({ tool_name: "Bash", tool_input: { command: "sleep and more" } }));
      const r = await cli(
        [
          "hook",
          "late",
          harness,
          "--server",
          server.url,
          "--root",
          join(at, "mem"),
          "--protect",
          "x",
        ],
        { stdin, cwd: at, home },
      );
      expect(r).toMatchObject({ code: 0, err: "" });
    } finally {
      await server.close();
      workspace.close();
    }
    expect(logEvents(db)).toMatchObject([
      {
        op: "bypass_blocked",
        decision: "deny",
        policy_id: "engram/bypass/unread",
        actor: `agent:${harness}`,
      },
    ]);
    expect(unrecordedText(home)).toBeUndefined();
  },
);
