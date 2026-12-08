// Layer 6 (docs/conventions/testing.md), card E8.8 in a real browser: the
// inspector's approval queue at `#/queue`, on the approvals fixture
// workspace (fixtures/workspaces/approvals/, a routed policy). The approver
// ada sees each request's item, route and expiry; the request whose expiry
// her late attempt recorded shows as expired; Approve writes one promote
// event and Reject, with her reason, one retire event, each the plane's
// decision; an outsider sees no request. Then on a server with credentials
// (ADR 0042) the page acts as the key it was given in its address, which the
// address loses at once and no storage keeps; without one it asks for it.
//
// Chromium comes from `pnpm exec playwright install chromium`. Locally a
// missing browser skips with the reason printed; under CI (CI set) it fails.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Browser, chromium, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  approvalsWorkspace,
  builtUi,
  createFakeAdapter,
  createKey,
  type Listening,
  listen,
  loadPreset,
  migrate,
  openCredentials,
  openSqlite,
  UI_DIST,
  workspaceOf,
} from "../../packages/ui/test/workspace.ts";

const id = (n: number) => `01980000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const [EXPIRED, FIRST, SECOND] = [id(1), id(2), id(3)];

async function launch(): Promise<{ browser: Browser } | { skip: string }> {
  try {
    return { browser: await chromium.launch() };
  } catch (e) {
    const reason = `Chromium is not available (${String(e).split("\n")[0]}); run pnpm exec playwright install chromium`;
    if (process.env.CI) throw new Error(reason);
    return { skip: reason };
  }
}

const launched = await launch();
const skip = "skip" in launched ? launched.skip : undefined;
// Written to stderr directly: vitest drops console output of a file whose tests all skip.
if (skip) process.stderr.write(`[e2e] approval queue skipped: ${skip}\n`);

/** The queue's rows as the page shows them: item, state, may decide, route and expiry. */
async function rows(page: Page) {
  await page.getByTestId("queue").waitFor();
  return page
    .getByTestId("queue-request")
    .evaluateAll((rs) =>
      rs.map((r) => [
        r.getAttribute("data-item"),
        r.getAttribute("data-state"),
        r.getAttribute("data-may-decide"),
        r.querySelector('[data-testid="queue-route"]')?.textContent ?? "",
        r.querySelector('[data-testid="queue-expires"]')?.textContent ?? "",
      ]),
    );
}

const row = (page: Page, item: string) =>
  page.locator(`[data-testid="queue-request"][data-item="${item}"]`);

describe.skipIf(skip !== undefined)("the inspector's approval queue", () => {
  const browser = (launched as { browser: Browser }).browser;
  let fixture: Awaited<ReturnType<typeof approvalsWorkspace>>;
  let server: Listening;
  let page: Page;
  const failures: string[] = [];

  beforeAll(async () => {
    if (builtUi() === null)
      throw new Error(`the inspector is not built in ${UI_DIST}; run make ui (make test-e2e does)`);
    fixture = await approvalsWorkspace();
    server = await listen(fixture.workspace, {
      port: 0,
      now: () => fixture.workload.now,
      auth: { insecureLoopback: true },
    });
    page = await browser.newPage();
    page.on("pageerror", (e) => failures.push(String(e)));
    page.on("console", (m) => m.type() === "error" && failures.push(m.text()));
  });

  afterAll(async () => {
    await browser.close();
    await server?.close();
  });

  it("shows the approver each request's item, route and expiry, the expired one as expired", async () => {
    await page.goto(`${server.url}/#/queue`);
    await row(page, SECOND).waitFor();
    expect(await rows(page)).toEqual([
      [EXPIRED, "expired", "false", "role:lead (route team)", "2026-11-19T10:00:00.000Z"],
      [FIRST, "pending", "true", "role:lead (route team)", "2026-11-19T12:30:00.000Z"],
      [SECOND, "pending", "true", "role:lead (route team)", "2026-11-19T12:40:00.000Z"],
    ]);
    expect(await row(page, EXPIRED).getByTestId("queue-state").textContent()).toBe("expired");
    expect(await row(page, EXPIRED).getByTestId("queue-closed").textContent()).toContain(
      "engram/approval/expired",
    );
    expect(await row(page, EXPIRED).getByTestId("queue-approve").count()).toBe(0);
  });

  it("Approve writes one promote event, the plane's allow, and the request shows approved", async () => {
    const logged = fixture.workspace.plane.events().length;
    await row(page, FIRST).getByTestId("queue-approve").click();
    const outcome = page.getByTestId("queue-outcome");
    await outcome.waitFor();
    expect(await outcome.getAttribute("data-op")).toBe("promote");
    expect(await outcome.getAttribute("data-decision")).toBe("allow");
    await expect.poll(() => row(page, FIRST).getAttribute("data-state")).toBe("approved");
    const added = fixture.workspace.plane.events().slice(logged);
    // The page's own queue reads append nothing: the one event is the approval.
    expect(added.map((e) => [e.op, e.decision, e.actor, e.item_id])).toEqual([
      ["promote", "allow", "person:ada", FIRST],
    ]);
  });

  it("Reject writes one retire event under engram/approval/refused, with the approver's reason", async () => {
    const logged = fixture.workspace.plane.events().length;
    await row(page, SECOND).getByTestId("queue-reason").fill("not ours to keep");
    await row(page, SECOND).getByTestId("queue-reject").click();
    await expect
      .poll(() => page.getByTestId("queue-outcome").getAttribute("data-op"))
      .toBe("retire");
    await expect.poll(() => row(page, SECOND).getAttribute("data-state")).toBe("denied");
    const added = fixture.workspace.plane.events().slice(logged);
    expect(added.map((e) => [e.op, e.decision, e.policy_id, e.item_id])).toEqual([
      ["retire", "allow", "engram/approval/refused", SECOND],
    ]);
    expect(added[0]?.reason).toContain("not ours to keep");
  });

  it("shows an outsider no request", async () => {
    await page.goto(`${server.url}/`);
    await page.getByTestId("viewer-id").fill("person:eve");
    await page.getByTestId("viewer-memberships").fill("person:eve");
    await page.getByTestId("viewer-apply").click();
    await expect.poll(() => page.getByTestId("viewer-current").textContent()).toContain("eve");
    await page.getByTestId("nav-queue").click();
    await page.getByTestId("queue-empty").waitFor();
    expect(await page.getByTestId("queue-request").count()).toBe(0);
  });

  it("acts as the key its address gave it, which the address loses and no storage keeps", async () => {
    const dir = mkdtempSync(join(tmpdir(), "engram-e2e-keys-"));
    let authed: Listening | undefined;
    try {
      const keys = join(dir, "keys.json");
      const ada = fixture.workload.actors.ada as Parameters<typeof createKey>[1]["actor"];
      const { key } = createKey(keys, {
        actor: ada,
        expires: "2026-12-31T00:00:00.000Z",
        now: fixture.workload.now,
      });
      const credentials = openCredentials({ keys }, (p) => p);
      if (credentials === undefined) throw new Error("no credentials");
      const keyed = await approvalsWorkspace();
      authed = await listen(keyed.workspace, {
        port: 0,
        now: () => keyed.workload.now,
        auth: { credentials },
      });
      const other = await browser.newPage();
      other.on("pageerror", (e) => failures.push(String(e)));
      // Without a key every call is 401, and the page asks for one.
      await other.goto(`${authed.url}/`);
      await other.getByTestId("key-form").waitFor();
      await other.getByTestId("key-input").fill(key);
      await other.getByTestId("key-apply").click();
      await expect.poll(() => other.getByTestId("viewer-current").textContent()).toContain("ada");
      await other.close();
      // Given as the whole fragment of a fresh page's address, the key is taken and the address loses it.
      const fresh = await browser.newPage();
      fresh.on("pageerror", (e) => failures.push(String(e)));
      await fresh.goto(`${authed.url}/#key=${encodeURIComponent(key)}`);
      await expect.poll(() => fresh.getByTestId("viewer-current").textContent()).toContain("ada");
      expect(fresh.url()).toMatch(/\/#\/$/);
      await fresh.getByTestId("nav-queue").click();
      await row(fresh, FIRST).waitFor();
      expect(fresh.url()).not.toContain("key=");
      expect(await fresh.getByTestId("viewer-current").textContent()).toContain("person:ada");
      // Evaluated in the page, whose globals the test's own types do not name.
      const stored = await fresh.evaluate(
        "({ local: localStorage.length, session: sessionStorage.length, cookie: document.cookie })",
      );
      expect(stored).toEqual({ local: 0, session: 0, cookie: "" });
      expect(await fresh.content()).not.toContain(key);
      await fresh.close();
      // Pasted into the address of a page already open (a hash change, no reload): taken too.
      const open = await browser.newPage();
      open.on("pageerror", (e) => failures.push(String(e)));
      await open.goto(`${authed.url}/`);
      await open.getByTestId("key-form").waitFor();
      await open.evaluate(`location.hash = ${JSON.stringify(`#key=${key}`)}`);
      await expect.poll(() => open.getByTestId("viewer-current").textContent()).toContain("ada");
      expect(open.url()).not.toContain("key=");
      await open.close();
    } finally {
      await authed?.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("raised no error on the page but the 401s a server with credentials answers before the key", () => {
    expect(failures.filter((f) => !f.includes("401"))).toEqual([]);
  });
});

// Card TW16 in a real browser: questions colleagues asked dana, under a
// policy that routes person scopes to their owner, shown in their own table
// above the held writes, each with its asker and words; Answer with a note
// writes the note and closes the question as answered, and Decline with a
// reply retires it under engram/approval/refused.
describe.skipIf(skip !== undefined)(
  "the inspector's queue: questions asked of the viewer (card TW16)",
  () => {
    // Its own browser: the describe above closes the shared one when it ends.
    let browser: Browser;
    const NOW = "2026-12-08T10:00:00.000Z";
    const dana = {
      id: "person:dana",
      level: "person" as const,
      memberships: ["person:dana"],
      source: "user" as const,
    };
    const asker = (name: string) => ({
      ...dana,
      id: `person:${name}`,
      memberships: [`person:${name}`],
    });
    let server: Listening;
    let page: Page;
    let plane: ReturnType<typeof workspaceOf>["plane"];
    const asked: string[] = [];
    const failures: string[] = [];

    beforeAll(async () => {
      if (builtUi() === null)
        throw new Error(
          `the inspector is not built in ${UI_DIST}; run make ui (make test-e2e does)`,
        );
      const db = openSqlite(":memory:");
      migrate(db);
      let n = 0;
      const policy = {
        ...loadPreset("medium"),
        approval: {
          routes: [{ scope: "person" as const, approvers: ["owner"], expires_after: 86_400 }],
        },
      };
      const workspace = workspaceOf(
        {
          db,
          adapter: createFakeAdapter(),
          policy,
          newId: () => `01980000-0000-7000-8000-9${String(++n).padStart(11, "0")}`,
        },
        { viewer: dana },
      );
      plane = workspace.plane;
      for (const [who, words] of [
        ["sam", "When does the deploy freeze start?"],
        ["kim", "Who keeps the release calendar?"],
      ] as const) {
        const a = await plane.askPerson(asker(who), dana.id, words, NOW);
        asked.push(a.ask_id as string);
      }
      server = await listen(workspace, {
        port: 0,
        now: () => NOW,
        auth: { insecureLoopback: true },
      });
      browser = await chromium.launch();
      page = await browser.newPage();
      page.on("pageerror", (e) => failures.push(String(e)));
      page.on("console", (m) => m.type() === "error" && failures.push(m.text()));
    });

    afterAll(async () => {
      await browser?.close();
      await server?.close();
    });

    const question = (item: string) =>
      page.locator(`[data-testid="queue-question"][data-item="${item}"]`);

    it("shows each question in its own table, with its asker and words, and no held write's row for it", async () => {
      await page.goto(`${server.url}/#/queue`);
      await page.getByTestId("queue-questions").waitFor();
      expect(await page.getByTestId("queue-question").count()).toBe(2);
      expect(
        await question(asked[0] as string)
          .getByTestId("queue-question-text")
          .textContent(),
      ).toBe("When does the deploy freeze start?");
      expect(await question(asked[0] as string).textContent()).toContain("person:sam");
      expect(await page.getByTestId("queue-request").count()).toBe(0);
    });

    it("Answer writes the note, granted to the asker, and closes the question as answered", async () => {
      const logged = plane.events().length;
      await question(asked[0] as string)
        .getByTestId("queue-answer-note")
        .fill("On the 15th.");
      await question(asked[0] as string)
        .getByTestId("queue-answer")
        .click();
      await expect
        .poll(() => page.getByTestId("queue-answered").getAttribute("data-outcome"))
        .toBe("answered");
      await expect
        .poll(() => question(asked[0] as string).getAttribute("data-state"))
        .toBe("answered");
      const added = plane.events().slice(logged);
      expect(added.map((e) => [e.op, e.decision, e.policy_id])).toEqual([
        ["write", "allow", "preset.medium/write/person"],
        ["retire", "allow", "engram/ask/answered"],
      ]);
      expect(added[0]?.item?.grants.map((g) => g.to)).toEqual(["person:sam"]);
    });

    it("Decline retires the question under engram/approval/refused, with the reply", async () => {
      const logged = plane.events().length;
      await question(asked[1] as string)
        .getByTestId("queue-decline-reply")
        .fill("ask Lee");
      await question(asked[1] as string)
        .getByTestId("queue-decline")
        .click();
      await expect
        .poll(() => question(asked[1] as string).getAttribute("data-state"))
        .toBe("denied");
      const added = plane.events().slice(logged);
      expect(added.map((e) => [e.op, e.policy_id])).toEqual([
        ["retire", "engram/approval/refused"],
      ]);
      expect((await plane.asks(asker("kim"), NOW))[0]?.reply).toBe("ask Lee");
    });

    it("raised no error on the page", () => {
      expect(failures).toEqual([]);
    });
  },
);
