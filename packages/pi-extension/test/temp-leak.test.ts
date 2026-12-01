// Card TMPLEAK: the layer 5 harness leaves no engram-s05-* folder in the
// system's temporary folder. pi wrote its credentials and model catalogue into
// each session's folder (.pi-agent/auth.json, models-store.json), and the
// harness never removed the folder at all (card X23's finding,
// docs/log/2026-12-01-x23-finding-pi-agent-dir-leak.md).
//
// The test points TMPDIR, TEMP and TMP at a fresh folder of its own (Node's
// tmpdir() reads them on every call), so what other test processes make in the
// shared temporary folder is never counted.
import { existsSync, mkdtempSync, readdirSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadPreset } from "@engram/core";
import { describe, expect, test } from "vitest";
import { createEngramExtension } from "../src/index.ts";
import {
  AT,
  freshLog,
  OMAR,
  removeSessionFolders,
  sessionFolders,
  startSession,
} from "./harness.ts";

const TMP_VARS = ["TMPDIR", "TEMP", "TMP"] as const;

/**
 * How long pi's last writes are waited for: before the fix they landed within
 * 10 ms of a folder's removal (2026-12-01); a real timer, since the writes are
 * pi's own, on no clock the test can inject.
 */
const SETTLE_MS = 300;
const settle = () => new Promise((resolve) => setTimeout(resolve, SETTLE_MS));

describe("acceptance (card TMPLEAK): the harness leaves no folder in the temporary folder", () => {
  test("a session run, resumed and removed leaves the temporary folder as it found it", async () => {
    const root = mkdtempSync(join(tmpdir(), "engram-tmpleak-test-"));
    const saved = Object.fromEntries(TMP_VARS.map((k) => [k, process.env[k]]));
    for (const k of TMP_VARS) process.env[k] = root;
    try {
      expect(tmpdir()).toBe(root);
      const policy = loadPreset("medium");
      const extension = () =>
        createEngramExtension({ ...freshLog(), policy, actor: OMAR, now: () => AT, recall: false });
      const first = await startSession(extension(), [{ text: "ok" }], ["memory_read"]);
      expect(first.cwd.startsWith(root)).toBe(true);
      expect(readdirSync(root)).toEqual([expect.stringMatching(/^engram-s05-/)]);
      // pi wrote nothing into the session's folder.
      expect(readdirSync(first.cwd)).toEqual([]);
      await first.session.prompt("hello");
      const second = await startSession(extension(), [{ text: "ok" }], ["memory_read"], {
        resume: { sessionManager: first.sessionManager, cwd: first.cwd },
      });
      await second.session.prompt("again");
      first.session.dispose();
      second.session.dispose();
      await settle();
      expect(readdirSync(first.cwd, { recursive: true })).toEqual([]);
      // A resumed session keeps its folder; the harness made one, and removes it.
      expect(sessionFolders()).toEqual([first.cwd]);
      await removeSessionFolders();
      await settle();
      expect(existsSync(first.cwd)).toBe(false);
      expect(readdirSync(root)).toEqual([]);
      expect(sessionFolders()).toEqual([]);
    } finally {
      for (const k of TMP_VARS) {
        const v = saved[k];
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
      await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 });
    }
  });
});
