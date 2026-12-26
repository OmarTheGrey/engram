// Layer 6: card TW16's questions in the queue, on the build that has the frozen
// products' sections (packages/ui/src/frozen/types.ts, make ui-frozen); moved
// from approvals.e2e.test.ts unchanged when the console became Govern's alone.
import { type Browser, chromium, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { builtUi, listen, UI_DIST } from "../../packages/ui/test/frozen.ts";
import {
  createFakeAdapter,
  type Listening,
  loadPreset,
  migrate,
  openSqlite,
  workspaceOf,
} from "../../packages/ui/test/workspace.ts";
import { launch } from "./console.ts";

const launched = await launch();
const skip = "skip" in launched ? launched.skip : undefined;
if (skip) process.stderr.write(`[e2e] questions skipped: ${skip}\n`);
if ("browser" in launched) await launched.browser.close();

// Card TW16 in a real browser: questions colleagues asked dana, under a
// policy that routes person scopes to their owner, shown in their own table
// above the held writes, each with its asker and words; Answer with a note
// writes the note and closes the question as answered, and Decline with a
// reply retires it under engram/approval/refused.
describe.skipIf(skip !== undefined)(
  "the inspector's queue: questions asked of the viewer (card TW16)",
  () => {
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
          `the inspector is not built in ${UI_DIST}; run make ui-frozen (make test-e2e does)`,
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
