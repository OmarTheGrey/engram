// What the Govern console's browser tests share (card GV24): Chromium, a
// served fixture workspace with an API key per viewer, and a page signed in
// at an address. Locally a missing browser skips with the reason printed;
// under CI (CI set) it fails.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Browser, chromium, type Page } from "playwright";
import {
  createKey,
  type governWorkspace,
  type Listening,
  listen,
  openCredentials,
} from "../../packages/ui/test/workspace.ts";

export type Fixture = Awaited<ReturnType<typeof governWorkspace>>;
type HeldActor = Parameters<typeof createKey>[1]["actor"];

export async function launch(): Promise<{ browser: Browser } | { skip: string }> {
  try {
    return { browser: await chromium.launch() };
  } catch (e) {
    const reason = `Chromium is not available (${String(e).split("\n")[0]}); run pnpm exec playwright install chromium`;
    if (process.env.CI) throw new Error(reason);
    return { skip: reason };
  }
}

/** One suite's servers and pages: closed together, with every page error met on the way. */
export function consoleSuite(browser: Browser) {
  const dir = mkdtempSync(join(tmpdir(), "engram-e2e-console-"));
  const open: Listening[] = [];
  const failures: string[] = [];
  return {
    failures,
    /** Serves `workspace` with a key for `viewer`, a stats reader unless `reader` is false. */
    async serve(
      workspace: Fixture["workspace"],
      o: { now: string; viewer: unknown; reader?: boolean; ui?: string },
    ): Promise<{ url: string; key: string }> {
      const file = join(dir, `keys-${open.length}.json`);
      const actor = o.viewer as HeldActor;
      const { key } = createKey(file, { actor, expires: "2099-01-01T00:00:00.000Z", now: o.now });
      const credentials = openCredentials({ keys: file }, (p) => p);
      if (credentials === undefined) throw new Error("no credentials");
      const s = await listen(workspace, {
        port: 0,
        now: () => o.now,
        auth: { credentials },
        ...(o.ui === undefined ? {} : { ui: o.ui }),
        statsReaders: o.reader === false ? [] : [actor.id],
      });
      open.push(s);
      return { url: s.url, key };
    },
    /** A page at `hash`, signed in with `key`. */
    async signedIn(
      at: { url: string; key: string },
      hash = "#/govern",
      viewport = { width: 1360, height: 900 },
    ): Promise<Page> {
      const p = await browser.newPage({ viewport });
      p.on("pageerror", (e) => failures.push(String(e)));
      await p.goto(`${at.url}/${hash}`);
      await p.getByTestId("key-input").fill(at.key);
      await p.getByTestId("key-apply").click();
      await p.getByTestId("viewer-current").waitFor();
      return p;
    },
    async close(): Promise<void> {
      await browser.close();
      for (const s of open) await s.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

/** Goes to `hash` in an open page and waits for `ready`. */
export async function go(page: Page, hash: string, ready: string): Promise<void> {
  await page.evaluate(`window.location.hash = ${JSON.stringify(hash)}`);
  await page.getByTestId(ready).first().waitFor();
}
