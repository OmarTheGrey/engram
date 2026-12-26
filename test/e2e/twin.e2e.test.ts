// Layer 6 (docs/conventions/testing.md), card E9.4's acceptance in a real
// browser: the twin screens. The twin fixture workspace (fixtures/workspaces/
// twin/, under packages/pi-package/profiles/twin.yaml) is built at test time
// through the generated client in process, served on a loopback port with
// the built UI (make ui), and Chromium, driven by the `playwright` library,
// opens it as dana. It checks the person versus role lanes, then works the
// grants editor: a grant added and one removed are each one update event in
// the plane's log and a row on the timeline; grants the plane refuses (no
// expiry, on model content, on another member's role item) are deny events
// the editor shows with their rule; and the grantee's view follows the
// grants. A grant change recorded as an event is the card's acceptance.
//
// Card TW10's acceptance, the second describe: the twin profile screen at
// #/twin on the profile fixture (fixtures/workspaces/twin/profile.json). Dana
// reads her twin by facet, confirmed apart from guessed, each line with its
// source and who can read it; she corrects one fact, retires one, confirms a
// guess and withholds one, each one route call the plane decides (counted
// from the page's own requests), and the screen then shows the new state; a
// stale act is refused with its rule and reason on screen; and sam, a
// grantee, sees only what was granted to him and is offered no act.
//
// Chromium comes from `pnpm exec playwright install chromium`. Locally a
// missing browser skips with the reason printed; under CI (CI set) it fails.
import { readFileSync } from "node:fs";
import { type Browser, chromium, type Locator, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  answerTwin,
  type MemoryEvent,
  markReviewFirst,
  twinDeliveries,
  twinEvidence,
  writeFact,
} from "../../packages/core/src/index.ts";
import { renderTwinAnswer } from "../../packages/server/src/routes.ts";
import { builtUi, listen, UI_DIST } from "../../packages/ui/test/frozen.ts";
import {
  createFakeAdapter,
  type Listening,
  migrate,
  openSqlite,
  parsePolicy,
  TWIN_PROFILE,
  twinProfileWorkspace,
  twinWorkspace,
  workspaceOf,
} from "../../packages/ui/test/workspace.ts";

const ids = (n: number[]) => n.map((k) => `01970000-0000-7000-8000-${String(k).padStart(12, "0")}`);
const [ONE, TWO, THREE, FOUR, FIVE, SIX] = ids([1, 2, 3, 4, 5, 6]) as string[];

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
if (skip) process.stderr.write(`[e2e] twin screens skipped: ${skip}\n`);

describe.skipIf(skip !== undefined)("the twin screens on the twin fixture workspace", () => {
  const browser = (launched as { browser: Browser }).browser;
  let fixture: Awaited<ReturnType<typeof twinWorkspace>>;
  let server: Listening;
  let page: Page;
  const outside: string[] = [];
  const failures: string[] = [];

  const card = (itemId: string): Locator =>
    page.locator(`[data-testid="lane-item"][data-id="${itemId}"]`);
  const laneItems = async (group: string) =>
    (
      await page
        .locator(`[data-testid="lane-group"][data-group="${group}"] [data-testid="lane-item"]`)
        .evaluateAll((items) => items.map((i) => i.getAttribute("data-id") ?? ""))
    ).sort();
  /** The update events the plane appended since `seq`, in log order. */
  const updatesAfter = (seq: number) =>
    fixture.workspace.plane.events().filter((e) => e.op === "update" && e.seq > seq);
  const lastSeq = () => fixture.workspace.plane.events().at(-1)?.seq ?? -1;
  /** The grants the editor lists on an item, as `to` values (review M4). */
  const listed = (itemId: string) =>
    card(itemId)
      .getByTestId("grant")
      .evaluateAll((gs) => gs.map((g) => g.getAttribute("data-to")));

  /**
   * Adds a grant on an item through the editor and waits for the plane's
   * decision on screen; returns the one update event it appended.
   */
  async function addGrant(itemId: string, to: string, expires: string, cls = "semantic") {
    const since = lastSeq();
    const form = card(itemId).getByTestId("grant-add");
    await form.locator("summary").click();
    await form.getByTestId("grant-to").fill(to);
    await form.getByTestId("grant-class").selectOption(cls);
    await form.getByTestId("grant-expires").fill(expires);
    await form.getByTestId("grant-submit").click();
    return settled(itemId, since);
  }

  /** Waits for the one update event since `since` to be shown as the item's outcome, and the timeline to list it. */
  async function settled(itemId: string, since: number) {
    await expect.poll(() => updatesAfter(since).length).toBe(1);
    const [event] = updatesAfter(since);
    if (!event) throw new Error("no update event");
    await expect
      .poll(() => card(itemId).getByTestId("grant-outcome").getAttribute("data-event"))
      .toBe(event.id);
    await page.locator(`[data-testid="timeline-row"][data-id="${event.id}"]`).waitFor();
    return event;
  }

  beforeAll(async () => {
    if (builtUi() === null)
      throw new Error(
        `the inspector is not built in ${UI_DIST}; run make ui-frozen (make test-e2e does)`,
      );
    fixture = await twinWorkspace();
    server = await listen(fixture.workspace, {
      port: 0,
      now: () => fixture.workload.now,
      auth: { insecureLoopback: true },
    });
    page = await browser.newPage();
    page.on("request", (r) => {
      if (!r.url().startsWith(`${server.url}/`)) outside.push(r.url());
    });
    page.on("pageerror", (e) => failures.push(String(e)));
    page.on("console", (m) => m.type() === "error" && failures.push(m.text()));
    await page.goto(`${server.url}/`);
    await page.getByTestId("lane-item").first().waitFor();
  });

  afterAll(async () => {
    await browser.close();
    await server?.close();
  });

  it("shows the viewer's person scope and role scope as separate lanes, under the twin profile", async () => {
    expect(await page.getByTestId("lanes-policy").textContent()).toBe("profile.twin v1");
    expect(
      await page
        .getByTestId("lane-group")
        .evaluateAll((gs) => gs.map((g) => g.getAttribute("data-group"))),
    ).toEqual(["person", "role"]);
    expect(await laneItems("person")).toEqual([ONE, TWO, SIX].sort());
    expect(await laneItems("role")).toEqual([THREE, FOUR].sort());
    expect(
      await page
        .locator('[data-testid="lane-group"][data-group="role"] [data-testid="lane"]')
        .getAttribute("data-kind"),
    ).toBe("role");
    // Sam's person scope is not the viewer's to read.
    expect(await card(FIVE as string).count()).toBe(0);
  });

  it("lists each item's grants", async () => {
    expect(
      await card(TWO as string)
        .getByTestId("grant")
        .evaluateAll((gs) => gs.map((g) => g.getAttribute("data-to"))),
    ).toEqual(["person:sam"]);
    expect(
      await card(ONE as string)
        .getByTestId("grants-none")
        .count(),
    ).toBe(1);
  });

  it("records a grant added in the editor as one update event, and lists the grant", async () => {
    const event = await addGrant(ONE as string, "person:sam", "2026-12-19");
    expect(event).toMatchObject({
      decision: "allow",
      actor: "person:dana",
      item_id: ONE,
      policy_id: "engram/grant/change",
    });
    expect(event.reason).toContain("added grant to person:sam");
    expect(event.item?.grants).toEqual([
      { to: "person:sam", class: "semantic", mode: "read", expires: "2026-12-19T00:00:00Z" },
    ]);
    const outcome = card(ONE as string).getByTestId("grant-outcome");
    expect(await outcome.getAttribute("data-decision")).toBe("allow");
    await card(ONE as string)
      .getByTestId("grant")
      .first()
      .waitFor();
    expect(
      await card(ONE as string)
        .getByTestId("grant")
        .evaluateAll((gs) => gs.map((g) => g.getAttribute("data-to"))),
    ).toEqual(["person:sam"]);
  });

  it("records a grant the plane refuses as a deny event, shown with its rule, and lists the grants unchanged", async () => {
    const before = await Promise.all([ONE, SIX, FOUR].map((i) => listed(i as string)));
    const noExpiry = await addGrant(ONE as string, "person:lee", "");
    expect(noExpiry).toMatchObject({ decision: "deny", policy_id: "engram/write/grant" });
    const outcome = card(ONE as string).getByTestId("grant-outcome");
    expect(await outcome.getAttribute("data-decision")).toBe("deny");
    expect(await outcome.getByTestId("grant-outcome-policy").textContent()).toBe(
      "engram/write/grant",
    );
    expect(await outcome.textContent()).toContain("has no expiry");

    // Card E2.21: the twin profile's cap, shown beside the expiry and in the refusal.
    expect(
      await card(ONE as string)
        .getByTestId("grant-cap-note")
        .textContent(),
    ).toContain("365 days");
    const capped = await addGrant(ONE as string, "person:lee", "2028-01-01");
    expect(capped).toMatchObject({ decision: "deny", policy_id: "engram/write/grant-expiry-cap" });
    expect(await outcome.getByTestId("grant-outcome-policy").textContent()).toBe(
      "engram/write/grant-expiry-cap",
    );
    expect(await outcome.textContent()).toContain("the limit of 365 days");
    expect(await outcome.textContent()).toContain("expires 2028-01-01T00:00:00Z");

    const model = await addGrant(SIX as string, "person:sam", "2026-12-19");
    expect(model).toMatchObject({ decision: "deny", policy_id: "engram/write/grant" });
    expect(model.reason).toContain("model content carries no grants");

    const lees = await addGrant(FOUR as string, "person:sam", "2026-12-19");
    expect(lees).toMatchObject({ decision: "deny", policy_id: "engram/grant/owner" });
    expect(
      await card(FOUR as string)
        .getByTestId("grant-outcome")
        .textContent(),
    ).toContain("only its owner person:lee");
    // Each refusal left the grants the editor lists as they were (review M4).
    expect(await Promise.all([ONE, SIX, FOUR].map((i) => listed(i as string)))).toEqual(before);
  });

  it("lists every grant to the owner, which a grantee sees only its own of (review M2)", async () => {
    const event = await addGrant(ONE as string, "person:lee", "2026-12-19");
    expect(event).toMatchObject({ decision: "allow", policy_id: "engram/grant/change" });
    await expect.poll(() => listed(ONE as string)).toEqual(["person:sam", "person:lee"]);
    expect(
      await card(ONE as string)
        .getByTestId("grants-yours")
        .count(),
    ).toBe(0);
  });

  it("records a grant removed in the editor as one update event, and the item lists none", async () => {
    const since = lastSeq();
    await card(TWO as string)
      .getByTestId("grant-remove")
      .click();
    const event = await settled(TWO as string, since);
    expect(event).toMatchObject({ decision: "allow", policy_id: "engram/grant/change" });
    expect(event.reason).toContain("removed grant to person:sam");
    await card(TWO as string)
      .getByTestId("grants-none")
      .waitFor();
  });

  it("card TW6: opens dana's twin profile on her person lane, a fact under its facet and the rest by class", async () => {
    // A profile fact of dana's own, written through the plane as the workload's writes are.
    const fact = ids([7])[0] as string;
    const written = await fixture.workspace.plane.write(
      fixture.workload.actors.dana as Parameters<typeof fixture.workspace.plane.write>[0],
      {
        id: fact,
        class: "semantic",
        scope: "person:dana",
        owner: "person:dana",
        content: { facet: "expertise", key: "domains", value: "release engineering" },
        provenance: {
          kind: "user",
          ref: "e2e",
          hash: `sha256:${"0".repeat(64)}`,
          actor: "person:dana",
        },
        confidence: 0.9,
        valid_from: fixture.workload.now,
        valid_to: null,
        ttl: null,
        grants: [],
        version: 1,
        lineage: [],
        status: "active",
        store_ref: null,
        schema_version: 1,
      },
      fixture.workload.now,
    );
    expect(written.event.decision).toBe("allow");
    const panel = page.locator('[data-testid="profile-panel"][data-person="person:dana"]');
    const reads = fixture.workspace.plane.events().filter((e) => e.op === "read").length;
    await panel.getByTestId("profile-open").click();
    await panel.getByTestId("profile-body").waitFor();
    // One read through the plane, as the viewer, made when the panel opened.
    expect(fixture.workspace.plane.events().filter((e) => e.op === "read").length).toBe(reads + 1);
    const row = panel.locator(
      `[data-testid="profile-facet"][data-facet="expertise"] [data-testid="profile-row"][data-id="${fact}"]`,
    );
    expect(await row.getAttribute("data-standing")).toBe("confirmed");
    expect(await row.textContent()).toContain("domains: release engineering");
    // The workload's plain notes are no facts: their own heading, no standing word, and the
    // role note dana owns is among them (card TW6's review: the person's own items elsewhere).
    const notes = await panel
      .getByTestId("profile-note-row")
      .evaluateAll((rows) => rows.map((r) => r.getAttribute("data-id")));
    expect(notes).toEqual(expect.arrayContaining([ONE, SIX, THREE]));
    // Each standing shown apart with its count.
    const counts = await panel
      .getByTestId("profile-standing")
      .evaluateAll((rows) =>
        rows.map((r) => [r.getAttribute("data-standing"), r.textContent?.replace(/\D+/g, "")]),
      );
    expect(counts).toEqual([
      ["confirmed", "1"],
      ["adopted", "0"],
      ["guessed", "0"],
      ["external", "0"],
    ]);
    expect(await panel.getByTestId("profile-budget").textContent()).toContain("nothing omitted");
  });

  it("card TW9: runs the twin interview on dana's own lane, each saved answer one user-sourced write, the profile growing", async () => {
    const panel = page.getByTestId("interview-panel");
    expect(await panel.count()).toBe(1);
    const reads = fixture.workspace.plane.events().filter((e) => e.op === "read").length;
    await panel.getByTestId("interview-open").click();
    await panel.getByTestId("interview-question").waitFor();
    // One read through the plane, as the viewer, of the viewer's own profile.
    expect(fixture.workspace.plane.events().filter((e) => e.op === "read").length).toBe(reads + 1);
    expect(await panel.getByTestId("interview-question").getAttribute("data-question")).toBe(
      "role",
    );
    expect(await panel.getByTestId("interview-progress").textContent()).toContain(
      "0 of 13 answered",
    );
    const since = lastSeq();
    await panel.getByTestId("interview-answer").fill("Release manager; I own the release train.");
    await panel.getByTestId("interview-save").click();
    await expect
      .poll(() => panel.getByTestId("interview-saved").getAttribute("data-decision"))
      .toBe("allow");
    const written = fixture.workspace.plane
      .events()
      .filter((e) => e.op === "write" && e.seq > since);
    expect(written).toHaveLength(1);
    expect(written[0]?.item?.provenance.kind).toBe("user");
    expect(written[0]?.item?.content).toEqual({
      facet: "identity",
      key: "role",
      value: "Release manager; I own the release train.",
    });
    // The next question with no answer, and the profile grown below with the finish line.
    expect(await panel.getByTestId("interview-question").getAttribute("data-question")).toBe(
      "team",
    );
    expect(await panel.getByTestId("interview-fact").first().textContent()).toContain(
      "role: Release manager; I own the release train.",
    );
    expect(await panel.getByTestId("interview-finish").textContent()).toMatch(
      /^your twin now knows \d+ things? about you in \d+ facets?; nothing is shared until you grant it$/,
    );
    // The share suggestion names the answer just written (card TW9's review).
    expect(await panel.getByTestId("interview-share").getAttribute("data-id")).toBe(
      written[0]?.item?.id,
    );
    expect(await panel.getByTestId("interview-saved").getAttribute("data-outcome")).toBe("written");
    // A list question takes one entry a line.
    // The title skipped too, then the skills, a list.
    await panel.getByTestId("interview-skip").click();
    await panel.getByTestId("interview-skip").click();
    expect(await panel.getByTestId("interview-question").getAttribute("data-question")).toBe(
      "skills",
    );
    await panel.getByTestId("interview-answer").fill("release trains\nchange freezes\n");
    await panel.getByTestId("interview-save").click();
    await expect
      .poll(() =>
        fixture.workspace.plane
          .events()
          .filter((e) => e.op === "write" && e.seq > since)
          .map((e) => e.item?.content),
      )
      .toContainEqual({
        facet: "expertise",
        key: "work_skills",
        value: ["release trains", "change freezes"],
      });
  });

  it("card TW7: a keyed write closes dana's earlier preference; the panel shows the new value, a proposal waiting and, as of an earlier time, the old one", async () => {
    const deps = fixture.workspace.deps;
    const now = fixture.workload.now;
    const before = new Date(Date.parse(now) - 86_400_000).toISOString();
    const dana = fixture.workload.actors.dana as Parameters<typeof writeFact>[1];
    const meetings = (value: string) => ({ facet: "preferences", key: "meetings", value });
    const old = await writeFact(
      deps,
      dana,
      { fact: meetings("mornings"), valid_from: before },
      now,
    );
    const next = await writeFact(deps, dana, { fact: meetings("afternoons") }, now);
    expect(next.outcome).toBe("superseded");
    const proposed = await writeFact(
      deps,
      { ...dana, source: "model" },
      { fact: meetings("evenings") },
      now,
    );
    expect(proposed.outcome).toBe("proposed");
    const panel = page.locator('[data-testid="profile-panel"][data-person="person:dana"]');
    await panel.getByTestId("profile-open").click();
    const row = (id: string) =>
      panel.locator(
        `[data-testid="profile-facet"][data-facet="preferences"] [data-testid="profile-row"][data-id="${id}"]`,
      );
    await row(next.item?.id as string).waitFor();
    expect(await row(old.item?.id as string).count()).toBe(0);
    const waiting = panel.locator(
      `[data-testid="profile-waiting-row"][data-id="${proposed.item?.id}"]`,
    );
    expect(await waiting.getByTestId("profile-proposal").textContent()).toBe(
      `update: would replace ${next.item?.id} (afternoons, user); it cannot be accepted as it stands: write the new value yourself, which ends ${next.item?.id} and answers this proposal`,
    );
    // As of the day before, the slot held the earlier value.
    await panel.getByTestId("profile-at").fill(before);
    await panel.getByTestId("profile-open").click();
    await panel.getByTestId("profile-valid-at").waitFor();
    await row(old.item?.id as string).waitFor();
    expect(await row(next.item?.id as string).count()).toBe(0);
    await panel.getByTestId("profile-at").fill("");
  });

  it("card TW8: confirms dana's twin's guess as her own from her profile; the statement stands confirmed, naming the guess", async () => {
    const deps = fixture.workspace.deps;
    const now = fixture.workload.now;
    const dana = fixture.workload.actors.dana as Parameters<typeof writeFact>[1];
    const guess = await writeFact(
      deps,
      { ...dana, source: "model" },
      { fact: { facet: "tone", key: "register", value: "plain and brief" } },
      now,
    );
    const guessId = guess.item?.id as string;
    expect(guess.item?.provenance.kind).toBe("model");
    const panel = page.locator('[data-testid="profile-panel"][data-person="person:dana"]');
    await panel.getByTestId("profile-open").click();
    const row = panel.locator(`[data-testid="profile-row"][data-id="${guessId}"]`);
    await row.waitFor();
    expect(await row.getAttribute("data-standing")).toBe("guessed");
    // The words are shown before they become hers (card TW8's review, finding 9).
    await row.getByTestId("profile-confirm-open").click();
    expect(await panel.getByTestId("profile-confirm-words").textContent()).toBe(
      "register: plain and brief",
    );
    await panel.getByTestId("profile-confirm").click();
    await expect
      .poll(() => panel.getByTestId("profile-confirm-result").textContent())
      .toContain("confirmed:");
    // The guess is gone from the profile; the statement stands confirmed, naming it.
    await expect.poll(() => row.count()).toBe(0);
    const statement = panel.locator('[data-testid="profile-row"][data-standing="confirmed"]', {
      has: page.getByTestId("profile-confirms"),
    });
    await statement.first().waitFor();
    expect(await statement.first().getByTestId("profile-confirms").textContent()).toBe(
      `confirms the twin's guess ${guessId}`,
    );
    // One user-sourced write of the statement and the guess's retirement, both dana's.
    const confirmations = fixture.workspace.plane
      .events()
      .filter((e) => e.decision === "allow" && e.reason.includes("a confirmation (card TW8"));
    expect(confirmations.map((e) => [e.actor, e.item?.provenance.kind])).toEqual([
      ["person:dana", "user"],
    ]);
  });

  it("shows the grantee, through a grant, only what is granted to it now", async () => {
    await page.getByTestId("viewer-id").fill("person:sam");
    await page.getByTestId("viewer-memberships").fill("person:sam");
    await page.getByTestId("viewer-apply").click();
    await expect
      .poll(() => page.getByTestId("viewer-current").textContent())
      .toContain("person:sam");
    await page.locator('[data-testid="lane-group"][data-group="granted"]').waitFor();
    expect(await laneItems("granted")).toEqual([ONE]);
    // Item one also carries a grant to lee, which sam is not shown (review M2).
    expect(await listed(ONE as string)).toEqual(["person:sam"]);
    expect(
      await card(ONE as string)
        .getByTestId("grants-yours")
        .textContent(),
    ).toContain("person:dana sees all of them");
    expect(await laneItems("person")).toEqual([FIVE]);
    expect(
      await page
        .locator('[data-testid="lane-group"][data-group="role"] [data-testid="lane-group-empty"]')
        .count(),
    ).toBe(1);
    // An item reached through a grant offers no editor; its grants are the owner's to change.
    expect(
      await card(ONE as string)
        .getByTestId("grant-add")
        .count(),
    ).toBe(0);
  });

  it("card TW6: shows the grantee dana's twin profile with only what is granted to it, and no count of the rest", async () => {
    const panel = page.locator('[data-testid="profile-panel"][data-person="person:dana"]');
    await panel.getByTestId("profile-open").click();
    await panel.getByTestId("profile-body").waitFor();
    const shown = await panel
      .locator('[data-testid="profile-row"], [data-testid="profile-note-row"]')
      .evaluateAll((rows) => rows.map((r) => r.getAttribute("data-id")));
    expect(shown).toEqual([ONE]);
    expect(await panel.getByTestId("profile-left-out").count()).toBe(0);
    expect(await panel.getByTestId("profile-not-owned").count()).toBe(0);
    expect(await panel.getByTestId("profile-waiting").count()).toBe(0);
    expect(await panel.getByTestId("profile-counts").textContent()).not.toContain("waiting");
  });

  it("fetched nothing but its own server, with no error on the page", () => {
    expect(outside).toEqual([]);
    expect(failures).toEqual([]);
  });
});

describe.skipIf(skip !== undefined)(
  "card TW10: the twin profile screen on the profile fixture",
  () => {
    let browser: Browser;
    let fixture: Awaited<ReturnType<typeof twinProfileWorkspace>>;
    let server: Listening;
    let page: Page;
    const outside: string[] = [];
    const failures: string[] = [];
    /** Every API call the page made, in order, as "POST /twin/facts". */
    const calls: string[] = [];
    const [ROLE, DOMAINS, WORKS_WITH, MEETINGS, CURRENT, REGISTER, AFTER_HOURS, NOTE] = ids([
      21, 22, 23, 24, 25, 26, 27, 28,
    ]) as [string, string, string, string, string, string, string, string];

    const line = (itemId: string): Locator =>
      page.locator(`[data-testid="twin-line"][data-id="${itemId}"]`);
    const facetLines = (facet: string) =>
      page
        .locator(`[data-testid="twin-facet"][data-facet="${facet}"] [data-testid="twin-line"]`)
        .evaluateAll((ls) =>
          ls.map((l) => [l.getAttribute("data-id"), l.getAttribute("data-badge")]),
        );
    const lastSeq = () => fixture.workspace.plane.events().at(-1)?.seq ?? -1;
    /** The events since `seq` but the reads: what the act itself appended. */
    const eventsAfter = (seq: number): MemoryEvent[] =>
      fixture.workspace.plane.events().filter((e) => e.seq > seq && e.op !== "read");
    /** The calls the page made since `from` that change something: every one but the reads. */
    const READS = new Set([
      "POST /twin/profile",
      "POST /who-can-read/item",
      "POST /withholds",
      "POST /read",
      "POST /events",
      "POST /events/attestations",
      "GET /viewer",
    ]);
    const actsSince = (from: number) =>
      calls.slice(from).filter((c) => !READS.has(c) && !c.startsWith("POST /read/"));

    /** Opens an act on a line, answers its dialog, and waits for the plane's outcome on screen. */
    async function act(itemId: string, name: string, typed?: string) {
      const from = calls.length;
      const since = lastSeq();
      await line(itemId).locator(`[data-testid="twin-act"][data-act="${name}"]`).click();
      const dialog = page.getByTestId("twin-dialog");
      await dialog.waitFor();
      expect(await dialog.getAttribute("data-act")).toBe(name);
      if (typed !== undefined) await dialog.getByTestId("twin-correct-value").fill(typed);
      await dialog.getByTestId("twin-dialog-go").click();
      const outcome = page.getByTestId("twin-outcome");
      await expect.poll(() => outcome.getAttribute("data-act")).toBe(name);
      await expect.poll(() => outcome.getAttribute("data-item")).toBe(itemId);
      // The screen reads the profile again after the act.
      await expect
        .poll(() => calls.slice(from).filter((c) => c === "POST /twin/profile").length)
        .toBe(1);
      await page
        .getByTestId("twin-page")
        .locator('[data-testid="twin-lines"][data-busy="false"]')
        .waitFor();
      return { outcome, acts: actsSince(from), events: eventsAfter(since) };
    }

    beforeAll(async () => {
      if (builtUi() === null)
        throw new Error(
          `the inspector is not built in ${UI_DIST}; run make ui-frozen (make test-e2e does)`,
        );
      browser = await chromium.launch();
      fixture = await twinProfileWorkspace();
      server = await listen(fixture.workspace, {
        port: 0,
        now: () => fixture.workload.now,
        auth: { insecureLoopback: true },
      });
      page = await browser.newPage();
      page.on("request", (r) => {
        if (!r.url().startsWith(`${server.url}/`)) outside.push(r.url());
        const path = new URL(r.url()).pathname;
        if (path.startsWith("/api/v1/"))
          calls.push(`${r.method()} ${path.slice("/api/v1".length)}`);
      });
      page.on("pageerror", (e) => failures.push(String(e)));
      page.on("console", (m) => m.type() === "error" && failures.push(m.text()));
      await page.goto(`${server.url}/#/twin`);
      await page.locator('[data-testid="twin-lines"][data-busy="false"]').waitFor();
    });

    afterAll(async () => {
      await browser?.close();
      await server?.close();
    });

    it("is reached from the header, and shows dana's twin by facet, confirmed apart from guessed", async () => {
      expect(await page.getByTestId("nav-twin").getAttribute("href")).toBe("#/twin");
      const root = page.getByTestId("twin-page");
      expect(await root.getAttribute("data-person")).toBe("person:dana");
      expect(await page.getByTestId("twin-heading").textContent()).toContain("Your twin");
      expect(await page.getByTestId("twin-counts").textContent()).toContain(
        "8 lines: 5 confirmed, 2 guessed, 1 note",
      );
      expect(await facetLines("identity")).toEqual([[ROLE, "confirmed"]]);
      expect(await facetLines("preferences")).toEqual([[MEETINGS, "confirmed"]]);
      expect(await facetLines("tone")).toEqual([[REGISTER, "guessed"]]);
      expect(await facetLines("boundaries")).toEqual([[AFTER_HOURS, "guessed"]]);
      expect(await line(NOTE).getAttribute("data-badge")).toBe("note");
      // Each standing with its count and what it means.
      expect(
        await page
          .getByTestId("twin-standing")
          .evaluateAll((s) =>
            s.map((x) => [x.getAttribute("data-standing"), x.getAttribute("data-count")]),
          ),
      ).toEqual([
        ["confirmed", "5"],
        ["adopted", "0"],
        ["guessed", "2"],
        ["external", "0"],
      ]);
    });

    it("shows each line's source and who can read it, from the plane's own answers", async () => {
      expect(await line(DOMAINS).getByTestId("twin-source").textContent()).toBe("your own words");
      expect(await line(REGISTER).getByTestId("twin-source").textContent()).toContain(
        "the twin's guess: an agent wrote it",
      );
      await expect
        .poll(() => line(DOMAINS).getByTestId("twin-readers").textContent())
        .toContain("person:sam (grant until 31 Dec 2026, 00:00 UTC)");
      expect(
        await line(DOMAINS)
          .getByTestId("twin-reader")
          .evaluateAll((r) => r.map((x) => x.getAttribute("data-who"))),
      ).toEqual(["you", "person:sam"]);
      expect(await line(ROLE).getByTestId("twin-readers").textContent()).toContain("only you");
      expect(await line(REGISTER).getByTestId("twin-readers").textContent()).toContain("only you");
      // The audience: everyone besides dana who reads part of her twin now.
      expect(
        await page
          .getByTestId("twin-audience-who")
          .evaluateAll((a) =>
            a.map((x) => [x.getAttribute("data-who"), x.getAttribute("data-lines")]),
          ),
      ).toEqual([["person:sam", "2"]]);
      // A guess offers confirm; a fact of hers does not; every line offers correct or retire.
      const actsOf = (id: string) =>
        line(id)
          .getByTestId("twin-act")
          .evaluateAll((b) => b.map((x) => x.getAttribute("data-act")));
      expect(await actsOf(REGISTER)).toEqual(["correct", "retire", "confirm", "withhold"]);
      expect(await actsOf(ROLE)).toEqual(["correct", "retire", "withhold"]);
      expect(await actsOf(NOTE)).toEqual(["retire", "withhold"]);
    });

    it("corrects a fact: one keyed write (POST /twin/facts) the plane decides, the slot's old value ended", async () => {
      const { outcome, acts, events } = await act(MEETINGS, "correct", "afternoons");
      expect(acts).toEqual(["POST /twin/facts"]);
      expect(await outcome.getAttribute("data-decision")).toBe("allow");
      expect(await outcome.getByTestId("twin-outcome-policy").textContent()).toBe(
        "profile.twin/write/person",
      );
      const written = events.filter((e) => e.op === "write" && e.decision === "allow");
      expect(written.map((e) => [e.actor, e.item?.provenance.kind])).toEqual([
        ["person:dana", "user"],
        ["person:dana", "user"],
      ]);
      const fact = written.find((e) => e.item_id !== MEETINGS);
      expect(fact?.item?.content).toEqual({
        facet: "preferences",
        key: "meetings",
        value: "afternoons",
      });
      // The screen shows the new state: the new fact holds the slot, the old one is gone.
      expect(await facetLines("preferences")).toEqual([[fact?.item_id, "confirmed"]]);
      expect(
        await line(fact?.item_id as string)
          .getByTestId("twin-value")
          .textContent(),
      ).toBe("afternoons");
    });

    it("retires a fact: its next version written retired through POST /items, and gone from the screen", async () => {
      const { outcome, acts, events } = await act(CURRENT, "retire");
      expect(acts).toEqual(["POST /items"]);
      expect(await outcome.getAttribute("data-decision")).toBe("allow");
      const written = events.filter((e) => e.op === "write");
      expect(written).toHaveLength(1);
      expect(written[0]).toMatchObject({
        decision: "allow",
        actor: "person:dana",
        item_id: CURRENT,
      });
      expect(written[0]?.item).toMatchObject({ status: "retired", version: 2 });
      expect(await line(CURRENT).count()).toBe(0);
      expect(await page.getByTestId("twin-empty").textContent()).toContain("projects");
    });

    it("confirms a guess as her own: one POST /twin/confirm, the statement confirmed and naming the guess", async () => {
      const { outcome, acts, events } = await act(REGISTER, "confirm");
      expect(acts).toEqual(["POST /twin/confirm"]);
      expect(await outcome.getAttribute("data-decision")).toBe("allow");
      expect(await outcome.textContent()).toContain("confirmed:");
      const statement = events.find((e) => e.op === "write" && e.item_id !== REGISTER);
      expect(statement?.item?.provenance.kind).toBe("user");
      expect(await facetLines("tone")).toEqual([[statement?.item_id, "confirmed"]]);
      expect(
        await line(statement?.item_id as string)
          .getByTestId("twin-note")
          .textContent(),
      ).toBe(`confirms the twin's guess ${REGISTER}`);
    });

    it("withholds a granted fact: one POST /withhold, the line held back and sam no longer among its readers", async () => {
      const { outcome, acts, events } = await act(WORKS_WITH, "withhold");
      expect(acts).toEqual(["POST /withhold"]);
      expect(await outcome.getAttribute("data-decision")).toBe("allow");
      expect(await outcome.getByTestId("twin-outcome-policy").textContent()).toBe(
        "engram/withhold/set",
      );
      expect(events.map((e) => [e.op, e.decision, e.policy_id])).toEqual([
        ["gate", "allow", "engram/withhold/set"],
      ]);
      expect(await line(WORKS_WITH).getAttribute("data-withheld")).toBe("true");
      await expect
        .poll(() => line(WORKS_WITH).getByTestId("twin-readers").textContent())
        .toContain("held back");
      expect(
        await line(WORKS_WITH)
          .getByTestId("twin-act")
          .evaluateAll((b) => b.map((x) => x.getAttribute("data-act"))),
      ).toEqual(["correct", "retire", "release"]);
      await expect
        .poll(() =>
          page
            .getByTestId("twin-audience-who")
            .evaluateAll((a) =>
              a.map((x) => [x.getAttribute("data-who"), x.getAttribute("data-lines")]),
            ),
        )
        .toEqual([["person:sam", "1"]]);
    });

    it("releases the withhold: one POST /withhold/release, sam a reader again; then withholds it once more", async () => {
      const released = await act(WORKS_WITH, "release");
      expect(released.acts).toEqual(["POST /withhold/release"]);
      expect(await released.outcome.getAttribute("data-decision")).toBe("allow");
      expect(released.events.map((e) => [e.op, e.decision])).toEqual([["gate", "allow"]]);
      expect(await line(WORKS_WITH).getAttribute("data-withheld")).toBe("false");
      await expect
        .poll(() =>
          page
            .getByTestId("twin-audience-who")
            .evaluateAll((a) =>
              a.map((x) => [x.getAttribute("data-who"), x.getAttribute("data-lines")]),
            ),
        )
        .toEqual([["person:sam", "2"]]);
      const again = await act(WORKS_WITH, "withhold");
      expect(again.acts).toEqual(["POST /withhold"]);
      expect(await line(WORKS_WITH).getAttribute("data-withheld")).toBe("true");
    });

    it("refuses a stale retire before any write: the item changed since the screen read it (fix pass, 3)", async () => {
      // Another surface writes a new version of the role after the screen read it.
      const now = fixture.workspace.plane
        .events()
        .filter((e) => e.item_id === ROLE && e.item !== undefined && e.item !== null)
        .at(-1)?.item;
      if (now === undefined || now === null) throw new Error("no role item");
      const dana = fixture.workload.actors.dana as Parameters<typeof writeFact>[1];
      const moved = await fixture.workspace.plane.write(
        dana,
        {
          ...now,
          version: now.version + 1,
          content: {
            facet: "identity",
            key: "role",
            value: "Release manager for payments and billing",
          },
          store_ref: null,
        } as typeof now,
        fixture.workload.now,
      );
      expect(moved.event.decision).toBe("allow");
      const from = calls.length;
      const since = lastSeq();
      await line(ROLE).locator('[data-testid="twin-act"][data-act="retire"]').click();
      await page.getByTestId("twin-dialog-go").click();
      await expect
        .poll(() => page.getByTestId("twin-dialog-problem").textContent())
        .toContain("changed since you read it (version 2 now, 1 shown)");
      // The by-id read only: no write was sent, and the plane appended nothing but that read.
      expect(actsSince(from)).toEqual([]);
      expect(eventsAfter(since)).toEqual([]);
      await page.getByTestId("twin-dialog-cancel").click();
      await page.getByTestId("twin-read").click();
      await expect
        .poll(() => line(ROLE).getByTestId("twin-value").textContent())
        .toBe("Release manager for payments and billing");
    });

    it("shows a refusal with its rule and reason: a guess confirmed elsewhere since the screen was read", async () => {
      // Another surface confirms the guess first, so the screen's line is stale.
      const dana = { ...(fixture.workload.actors.dana as Parameters<typeof writeFact>[1]) };
      const other = await fixture.workspace.plane.confirm(dana, AFTER_HOURS, fixture.workload.now);
      expect(other.decision).toBe("allow");
      const { outcome, acts, events } = await act(AFTER_HOURS, "confirm");
      expect(acts).toEqual(["POST /twin/confirm"]);
      expect(await outcome.getAttribute("data-decision")).toBe("deny");
      const [refusal] = events;
      expect(events).toHaveLength(1);
      expect(refusal?.decision).toBe("deny");
      expect(await outcome.getByTestId("twin-outcome-policy").textContent()).toBe(
        refusal?.policy_id,
      );
      expect(await outcome.getAttribute("data-event")).toBe(refusal?.id);
      // The screen read again shows the plane's state: the guess is gone, the statement stands.
      expect(await line(AFTER_HOURS).count()).toBe(0);
    });

    it("shows sam, a grantee, only the fact granted to him, with no act offered", async () => {
      await page.getByTestId("viewer-id").fill("person:sam");
      await page.getByTestId("viewer-memberships").fill("person:sam");
      await page.getByTestId("viewer-apply").click();
      await expect
        .poll(() => page.getByTestId("viewer-current").textContent())
        .toContain("person:sam");
      // A pasted link to dana's twin, as sam: the same page, the viewer kept.
      const twinHash = `#/twin/${encodeURIComponent("person:dana")}`;
      await page.evaluate(`window.location.hash = ${JSON.stringify(twinHash)}`);
      const root = page.locator('[data-testid="twin-page"][data-person="person:dana"]');
      await root.locator('[data-testid="twin-lines"][data-busy="false"]').waitFor();
      expect(await page.getByTestId("twin-heading").textContent()).toContain(
        "person:dana's twin, as you may see it",
      );
      const shown = await page
        .getByTestId("twin-line")
        .evaluateAll((ls) => ls.map((l) => l.getAttribute("data-id")));
      expect(shown).toEqual([DOMAINS]);
      expect(await page.getByTestId("twin-act").count()).toBe(0);
      await expect
        .poll(() => line(DOMAINS).getByTestId("twin-readers").textContent())
        .toContain("you");
      expect(await line(DOMAINS).getByTestId("twin-readers-yours").count()).toBe(1);
      expect(await page.getByTestId("twin-waiting").count()).toBe(0);
    });

    it("fetched nothing but its own server, with no error on the page", () => {
      expect(outside).toEqual([]);
      expect(failures).toEqual([]);
    });
  },
);

const HELD_NOW = "2026-12-09T10:00:00.000Z";
const heldId = (n: number) => `01990000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const DANA_ACTOR = {
  id: "person:dana",
  level: "person" as const,
  memberships: ["person:dana"],
  source: "user" as const,
};
const SAM_ACTOR = { ...DANA_ACTOR, id: "person:sam", memberships: ["person:sam"] };
const KIM_ACTOR = { ...DANA_ACTOR, id: "person:kim", memberships: ["person:kim"] };

/** Dana's twin under the twin profile with an owner's route; two answers held by her expertise mark. */
async function heldWorkspace() {
  const db = openSqlite(":memory:");
  migrate(db);
  let n = 900_000;
  const twin = parsePolicy(readFileSync(TWIN_PROFILE, "utf8"), "twin.yaml");
  const policy = {
    ...twin,
    id: "profile.twin+holds",
    approval: {
      routes: [{ scope: "person", approvers: ["owner" as const], expires_after: 7 * 86_400 }],
    },
  };
  const deps = { db, adapter: createFakeAdapter(), policy, newId: () => heldId(++n) };
  const workspace = workspaceOf(deps, { viewer: DANA_ACTOR });
  const expertise = heldId(1);
  const fact = (id: string, facet: string, key: string, value: string) => ({
    id,
    class: "semantic" as const,
    scope: "person:dana",
    owner: "person:dana",
    content: { facet, key, value },
    provenance: {
      kind: "user" as const,
      ref: "t",
      hash: `sha256:${"0".repeat(64)}`,
      actor: "person:dana",
    },
    confidence: 0.9,
    valid_from: "2026-11-01T00:00:00Z",
    valid_to: null,
    ttl: null,
    grants: ["person:sam", "person:kim"].map((to) => ({
      to,
      class: "semantic" as const,
      mode: "read" as const,
      expires: "2027-03-01T00:00:00Z",
    })),
    version: 1,
    lineage: [],
    status: "active" as const,
    store_ref: null,
    schema_version: 1 as const,
  });
  await workspace.plane.write(
    DANA_ACTOR,
    fact(
      expertise,
      "expertise",
      "languages",
      "Rust and <b>TypeScript</b> for the payments rewrite",
    ),
    "2026-11-16T00:00:00Z",
  );
  const marked = await markReviewFirst(
    deps,
    DANA_ACTOR,
    { facet: "expertise" },
    "2026-12-09T08:00:00Z",
  );
  if (marked.decision !== "allow") throw new Error(marked.event.reason);
  const answer = async (asker: typeof SAM_ACTOR) => {
    const ask = await twinEvidence(
      workspace.plane,
      asker,
      "person:dana",
      "the payments rewrite",
      "2026-12-09T09:00:00Z",
    );
    const r = await answerTwin(
      deps,
      { ...DANA_ACTOR, source: "model" },
      {
        read_id: ask.evidence.read_id,
        reply: {
          answer: `Dana's twin: according to Dana, the payments rewrite uses <b>Rust</b> [${expertise}].`,
        },
        model: "scripted/scripted-1",
      },
      "2026-12-09T09:05:00Z",
      renderTwinAnswer,
    );
    if (r.outcome !== "held" || r.item_id === null) throw new Error(r.message);
    return r.item_id;
  };
  return { workspace, expertise, toSam: await answer(SAM_ACTOR), toKim: await answer(KIM_ACTOR) };
}

// Card TW18's acceptance: a held answer approved in the inspector's queue.
// Dana marks her expertise facet review-first; Sam and Kim ask her twin and
// her agent's answers, citing her expertise, are held. In the inspector's
// queue at #/queue Dana sees each held answer with its text, its citations
// and its asker; she releases Sam's (one POST /twin/held/release, which the
// plane decides) and declines Kim's (one POST /approvals/refuse). Sam then
// receives the text, labelled as reviewed, and never the item; Kim receives
// the one refusal and never Dana's reason.
describe.skipIf(skip !== undefined)(
  "card TW18: a held answer approved in the inspector's queue",
  () => {
    let browser: Browser;
    let held: Awaited<ReturnType<typeof heldWorkspace>>;
    let server: Listening;
    let page: Page;
    const outside: string[] = [];
    const failures: string[] = [];
    const calls: string[] = [];
    const row = (itemId: string): Locator =>
      page.locator(`[data-testid="held-answer"][data-id="${itemId}"]`);

    beforeAll(async () => {
      if (builtUi() === null)
        throw new Error(
          `the inspector is not built in ${UI_DIST}; run make ui-frozen (make test-e2e does)`,
        );
      browser = await chromium.launch();
      held = await heldWorkspace();
      server = await listen(held.workspace, {
        port: 0,
        now: () => HELD_NOW,
        auth: { insecureLoopback: true },
      });
      page = await browser.newPage();
      page.on("request", (r) => {
        if (!r.url().startsWith(`${server.url}/`)) outside.push(r.url());
        const path = new URL(r.url()).pathname;
        if (path.startsWith("/api/v1/"))
          calls.push(`${r.method()} ${path.slice("/api/v1".length)}`);
      });
      page.on("pageerror", (e) => failures.push(String(e)));
      page.on("console", (m) => m.type() === "error" && failures.push(m.text()));
      await page.goto(`${server.url}/#/queue`);
      await row(held.toSam).waitFor();
    });

    afterAll(async () => {
      await browser?.close();
      await server?.close();
    });

    it("shows each held answer with its text, its citations and its asker, as text and never markup", async () => {
      expect(await row(held.toSam).getAttribute("data-asker")).toBe("person:sam");
      expect(await row(held.toKim).getAttribute("data-asker")).toBe("person:kim");
      expect(await row(held.toSam).getAttribute("data-state")).toBe("pending");
      expect(await row(held.toSam).getByTestId("held-text").textContent()).toContain(
        "has not reviewed it",
      );
      const cited = await row(held.toSam)
        .getByTestId("held-citation")
        .evaluateAll((cs) => cs.map((c) => c.getAttribute("data-id")));
      expect(cited).toEqual([held.expertise]);
      expect(await row(held.toSam).locator("b").count()).toBe(0);
    });

    it("releases Sam's: one POST /twin/held/release, the request released, and Sam receives the text, never the item", async () => {
      const from = calls.length;
      const before = held.workspace.plane.events().length;
      await row(held.toSam).getByTestId("held-release").click();
      const outcome = page.getByTestId("held-outcome");
      await expect.poll(() => outcome.getAttribute("data-outcome")).toBe("released");
      expect(calls.slice(from).filter((c) => c === "POST /twin/held/release")).toHaveLength(1);
      const added = held.workspace.plane.events().slice(before);
      const release = added.find((e) => e.op === "write" && e.item_id === held.toSam);
      expect(release?.decision).toBe("allow");
      expect(release?.item?.status).toBe("retired");
      expect(await outcome.getAttribute("data-event")).toBe(release?.id);
      const delivered = twinDeliveries(held.workspace.deps, SAM_ACTOR, HELD_NOW);
      expect(delivered).toHaveLength(1);
      expect(delivered[0]?.state).toBe("released");
      expect(delivered[0]?.text).toContain("reviewed it before it was sent");
      expect(JSON.stringify(delivered)).not.toContain(held.toSam);
      await expect.poll(() => row(held.toSam).getAttribute("data-state")).toBe("released");
    });

    it("declines Kim's: one POST /approvals/refuse; Kim receives the one refusal, never the reason", async () => {
      const from = calls.length;
      await row(held.toKim).getByTestId("held-decline-reason").fill("not for sharing");
      await row(held.toKim).getByTestId("held-decline").click();
      await expect
        .poll(() => page.getByTestId("held-outcome").getAttribute("data-outcome"))
        .toBe("declined");
      expect(calls.slice(from).filter((c) => c === "POST /approvals/refuse")).toHaveLength(1);
      const toKim = twinDeliveries(held.workspace.deps, KIM_ACTOR, HELD_NOW);
      expect(toKim.map((d) => [d.state, d.text])).toEqual([["refused", null]]);
      expect(JSON.stringify(toKim)).not.toContain("not for sharing");
    });

    it("fetched nothing but its own server, with no error on the page", () => {
      expect(outside).toEqual([]);
      expect(failures).toEqual([]);
    });
  },
);
