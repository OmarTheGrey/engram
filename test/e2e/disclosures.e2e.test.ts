// Layer 6, card TW14: who was told what, in the inspector in a real browser,
// the thesis demonstration of ADR 0063's decision 10. Under the twin profile
// Dana shares two notes with Sam and keeps one; her role note is read by
// Lee as a co-member of role:release-manager. On a server with credentials,
// Sam reads with his API key, Lee asks Dana's twin about hotfixes (given her
// role note by membership) and Kim asks it about salaries (refused); Dana
// then removes one of Sam's grants. The inspector is served under the
// loopback waiver with Dana as its viewer. Its page "Who was told" shows one
// lane per reader, the most recent first, each with how the reader was
// verified (Sam's API key), what each was told, under which grant and
// whether it still holds; Kim's lane says the ask was refused and told
// nothing; the time line lists every read and ask. Nothing of Dana's kept
// note and none of the readers' questions is on the page. An item's page
// answers who was told that item. A screenshot is written to
// .engram/e2e/told.png. Chromium as for the inspector's other tests.
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { type Browser, chromium, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { builtUi, listen, UI_DIST } from "../../packages/ui/test/frozen.ts";
import {
  attestingDb,
  createApp,
  createFakeAdapter,
  createKey,
  type Listening,
  migrate,
  openCredentials,
  openSqlite,
  parsePolicy,
  TWIN_PROFILE,
  workspaceOf,
} from "../../packages/ui/test/workspace.ts";

const REPO = resolve(fileURLToPath(import.meta.url), "../../..");
const SHOT = join(REPO, ".engram", "e2e", "told.png");
const NOW = "2026-12-08T12:00:00.000Z";
const ROLE = "role:release-manager";
const person = (name: string, memberships: string[] = []) => ({
  id: `person:${name}`,
  level: "person" as const,
  memberships: [`person:${name}`, ...memberships],
  source: "user" as const,
});
const DANA = person("dana", [ROLE]);
const SAM = person("sam");
const LEE = person("lee", [ROLE]);
const KIM = person("kim");
const ID = (n: number) => `01980000-0000-7000-8000-3${String(n).padStart(11, "0")}`;
const TRAIN = ID(1);
const STANDUPS = ID(2);
const PRIVATE = ID(3);
const HOTFIX = ID(4);
const toSam = {
  to: SAM.id,
  class: "semantic" as const,
  mode: "read" as const,
  expires: "2027-03-01T00:00:00.000Z",
};

function note(id: string, scope: string, content: string, grants: (typeof toSam)[] = []) {
  return {
    id,
    class: "semantic" as const,
    scope,
    owner: DANA.id,
    content,
    provenance: {
      kind: "user" as const,
      ref: "e2e",
      hash: `sha256:${"0".repeat(64)}`,
      actor: DANA.id,
    },
    confidence: 0.9,
    valid_from: "2026-11-01T00:00:00.000Z",
    valid_to: null,
    ttl: null,
    grants,
    version: 1,
    lineage: [],
    status: "active" as const,
    store_ref: null,
    schema_version: 1 as const,
  };
}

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
if (skip) process.stderr.write(`[e2e] disclosures skipped: ${skip}\n`);

describe.skipIf(skip !== undefined)("the inspector shows the owner who was told what", () => {
  const browser = (launched as { browser: Browser }).browser;
  let server: Listening;
  let page: Page;
  let dir = "";
  const failures: string[] = [];

  beforeAll(async () => {
    if (builtUi() === null)
      throw new Error(
        `the inspector is not built in ${UI_DIST}; run make ui-frozen (make test-e2e does)`,
      );
    const policy = parsePolicy(readFileSync(TWIN_PROFILE, "utf8"), TWIN_PROFILE);
    const raw = openSqlite(":memory:");
    migrate(raw);
    let n = 0;
    const newId = () => `01980000-0000-7000-8000-4${String(++n).padStart(11, "0")}`;
    const deps = { db: attestingDb(raw), adapter: createFakeAdapter(), policy, newId };
    const workspace = workspaceOf(deps, { viewer: DANA });
    const written = "2026-11-16T09:00:00.000Z";
    for (const it of [
      note(TRAIN, DANA.id, "The release train leaves at 15:00 UTC on Thursdays.", [toSam]),
      note(STANDUPS, DANA.id, "Dana prefers written standups to calls.", [toSam]),
      note(PRIVATE, DANA.id, "Dana's salary review is in March."),
      note(HOTFIX, ROLE, "Hotfixes need two approvals from the release managers."),
    ]) {
      const w = await workspace.plane.write(DANA, it, written);
      expect(w.event.decision, w.event.reason).toBe("allow");
    }
    // The colleagues act on a server with credentials, each with an API key.
    dir = mkdtempSync(join(tmpdir(), "engram-tw14-e2e-"));
    const keys = join(dir, "keys.json");
    const key = (actor: typeof SAM) =>
      createKey(keys, { actor, expires: "2026-12-29T12:00:00.000Z", now: NOW }).key;
    const [sam, lee, kim] = [key(SAM), key(LEE), key(KIM)];
    const credentials = openCredentials({ keys }, (p) => p);
    if (credentials === undefined) throw new Error("no credentials");
    let clock = "2026-11-20T09:30:00.000Z";
    const served = createApp(workspace, {
      port: 7313,
      now: () => clock,
      auth: { mode: "credentials", credentials, resource: "http://127.0.0.1:7313/" },
    });
    const post = async (path: string, body: unknown, bearer: string, at: string) => {
      clock = at;
      const r = await served.fetch(
        new Request(`http://127.0.0.1:7313/api/v1${path}`, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${bearer}` },
          body: JSON.stringify(body),
        }),
      );
      expect(r.status, `${path}: ${await r.clone().text()}`).toBe(200);
    };
    await post(
      "/read",
      { actor: SAM, text: "release train standups" },
      sam,
      "2026-11-20T09:30:00.000Z",
    );
    await post(
      "/twin/ask",
      { actor: LEE, person: DANA.id, question: "Do hotfixes need approvals?" },
      lee,
      "2026-11-24T14:05:00.000Z",
    );
    await post(
      "/twin/ask",
      { actor: KIM, person: DANA.id, question: "What is Dana's salary?" },
      kim,
      "2026-11-27T16:45:00.000Z",
    );
    // Dana stops sharing her standup note with Sam.
    const removed = await workspace.plane.changeGrants(
      DANA,
      STANDUPS,
      { remove: [toSam] },
      "2026-12-01T08:00:00.000Z",
    );
    expect(removed.event.decision, removed.event.reason).toBe("allow");
    mkdirSync(join(REPO, ".engram", "e2e"), { recursive: true });
    server = await listen(workspace, { port: 0, now: () => NOW, auth: { insecureLoopback: true } });
    page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
    page.on("pageerror", (e) => failures.push(String(e)));
    page.on("console", (m) => m.type() === "error" && failures.push(m.text()));
    await page.goto(`${server.url}/`);
    await page.getByTestId("nav-told").click();
    await page.getByTestId("told-lane").first().waitFor();
  });

  afterAll(async () => {
    await browser.close();
    await server?.close();
    if (dir !== "") rmSync(dir, { recursive: true, force: true });
  });

  it("shows one lane per reader, the most recent first, each with how the reader was verified", async () => {
    const lanes = page.getByTestId("told-lane");
    expect(await lanes.count()).toBe(3);
    expect(await lanes.evaluateAll((els) => els.map((e) => e.getAttribute("data-reader")))).toEqual(
      [KIM.id, LEE.id, SAM.id],
    );
    const samLane = page.locator(`[data-testid="told-lane"][data-reader="${SAM.id}"]`);
    expect(await samLane.getByTestId("told-verified").textContent()).toBe("API key");
    expect(await samLane.getByTestId("told-lane-grants").textContent()).toBe(`grant to ${SAM.id}`);
    expect(await page.getByTestId("told-reason").textContent()).toContain(
      "1 read through your grants and 2 asks of your twin (1 refused), by 3 readers",
    );
  });

  it("says what sam was told, under which grant, and whether it still holds", async () => {
    const samLane = page.locator(`[data-testid="told-lane"][data-reader="${SAM.id}"]`);
    const items = samLane.getByTestId("told-item");
    expect(await items.count()).toBe(2);
    const text = await samLane.textContent();
    expect(text).toContain("The release train leaves at 15:00 UTC on Thursdays.");
    expect(text).toContain("by your grant to person:sam until 1 Mar 2027, 00:00 UTC");
    const now = await samLane
      .getByTestId("told-grant-now")
      .evaluateAll((els) => els.map((e) => e.getAttribute("data-now")).sort());
    expect(now).toEqual(["held", "removed"]);
  });

  it("shows lee's ask given the role note by membership, and kim's refused ask told nothing", async () => {
    const leeLane = page.locator(`[data-testid="told-lane"][data-reader="${LEE.id}"]`);
    expect(await leeLane.textContent()).toContain(`by membership of ${ROLE}`);
    expect(await leeLane.getByTestId("told-lane-counts").textContent()).toContain(
      "1 ask of your twin",
    );
    const kimLane = page.locator(`[data-testid="told-lane"][data-reader="${KIM.id}"]`);
    expect(await kimLane.getByTestId("told-lane-counts").textContent()).toContain("1 refused");
    expect(await kimLane.getByTestId("told-lane-nothing").count()).toBe(1);
    const rows = page.getByTestId("told-row");
    expect(await rows.count()).toBe(3);
    expect(await rows.evaluateAll((els) => els.map((e) => e.getAttribute("data-outcome")))).toEqual(
      ["refused", "evidence", "returned"],
    );
  });

  it("shows nothing of the kept note and none of the questions", async () => {
    const body = (await page.getByTestId("told").textContent()) ?? "";
    expect(body).not.toContain("salary review");
    expect(body).not.toContain(PRIVATE.slice(-12));
    expect(body).not.toContain("Do hotfixes need");
    expect(body).not.toContain("What is Dana's salary");
    await page.screenshot({ path: SHOT, fullPage: true });
    expect(failures).toEqual([]);
  });

  it("answers who was told an item on its page", async () => {
    await page
      .locator(`[data-testid="told-lane"][data-reader="${SAM.id}"] [data-testid="told-item-open"]`)
      .first()
      .click();
    await page.getByTestId("told-panel-ask").click();
    const rows = page.getByTestId("told-panel-row");
    await rows.first().waitFor();
    expect(await rows.count()).toBe(1);
    expect(await rows.first().getAttribute("data-reader")).toBe(SAM.id);
    expect(failures).toEqual([]);
  });
});
