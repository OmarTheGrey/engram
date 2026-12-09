// Card TW18 in the terminal interface: an answer of dana's twin held for her
// review shows in the approval queue as a held answer, to its asker, with
// the first line of its prose; Release runs `engram twin held release <id>
// --reviewed-version <version>` through the router's confirmation, Edit runs
// `engram twin held edit <id> --answer <text>` with the field's words, and
// Reject declines it (`engram twin held decline`); sam is then given the
// text, or the one refusal.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadPreset, twinRefusal } from "@engram/core";
import { describe, expect, it } from "vitest";
import { command } from "../../src/registry.ts";
import type { TwinAnswerScreen } from "../../src/tui/screens/twin-answer.ts";
import { cli, tempDir, testId } from "../helpers.ts";
import { type Harness, startHarness } from "./harness.ts";

const ENTER = "\r";
const NOTE = testId(9201);

/** Dana's log with one answer of her twin to sam held for her review. */
async function seed() {
  const dir = await tempDir();
  writeFileSync(
    join(dir, "routed.json"),
    JSON.stringify({
      ...loadPreset("medium"),
      id: "fixture.holds",
      approval: { routes: [{ scope: "person", approvers: ["owner"], expires_after: 604800 }] },
    }),
  );
  writeFileSync(
    join(dir, "grant.json"),
    JSON.stringify({
      grants: [
        { to: "person:sam", class: "semantic", mode: "read", expires: "2027-12-31T00:00:00Z" },
      ],
    }),
  );
  mkdirSync(join(dir, "mem"), { recursive: true });
  const db = ["--db", join(dir, "engram.db"), "--policy", join(dir, "routed.json")];
  const dana = [...db, "--root", join(dir, "mem"), "--owner", "dana"];
  const as = (who: string) => ["--as", who, "--member", who];
  const w = await cli([
    ...["write", "--id", NOTE, "--content", "The runbook is in the wiki."],
    ...[...dana, "--file", join(dir, "grant.json")],
  ]);
  expect(w.code, w.err).toBe(0);
  const mark = await cli([
    ...["twin", "hold", "mark", "--asker", "person:sam"],
    ...[...dana, ...as("person:dana")],
  ]);
  expect(mark.code, mark.err).toBe(0);
  const ask = await cli([
    ...["twin", "ask", "dana", "Where", "is", "the", "runbook?"],
    ...[...db, ...as("person:sam"), "--json"],
  ]);
  expect(ask.code, ask.err).toBe(0);
  const readId = JSON.parse(ask.out).evidence.read_id as string;
  await cli([
    ...["twin", "answer", readId, "--reply", `Dana's twin: the wiki [${NOTE}].`, "--model", "m/x"],
    ...[...dana, ...as("person:dana")],
  ]);
  const ids = { n: 500 };
  const h = await startHarness({
    cwd: dir,
    home: dir,
    columns: 120,
    rows: 40,
    given: {
      owner: "dana",
      db: "engram.db",
      root: "mem",
      policy: "routed.json",
      member: ["person:dana"],
    },
    newId: () => testId(++ids.n),
  });
  const delivered = async () => (await cli(["twin", "delivered", ...db, ...as("person:sam")])).out;
  return { h, delivered, readId };
}

async function pressOn(h: Harness, id: string) {
  await h.focusField(id);
  await h.press(ENTER);
}

describe("a held answer in the approval queue", () => {
  it("shows to its asker with its prose's first line, and Release gives sam the text", async () => {
    const { h, delivered } = await seed();
    await h.press("Q");
    expect(h.screen()).toBe("review");
    let text = await h.text();
    expect(text).toContain("! person:sam");
    expect(text).toContain("held answer");
    expect(text).toContain("Dana's twin: the wiki");
    expect(text).toContain("Release lets it leave");
    await pressOn(h, "release");
    expect(h.overlay()).toBe("confirm");
    text = await h.text();
    expect(text).toContain("engram twin held release");
    expect(text).toContain("--reviewed-version 1");
    await h.press("y");
    text = await h.text();
    expect(text).toContain("released");
    expect(await delivered()).toContain("Dana's twin: the wiki");
    await h.quit();
  });

  it("Edit puts the typed words in its place, still held; Reject declines it and sam is refused", async () => {
    const { h, delivered } = await seed();
    await h.press("Q");
    await h.focusField("refusal");
    await h.type(`In my words: the wiki [${NOTE}].`);
    await pressOn(h, "edit");
    expect(h.overlay()).toBe("confirm");
    expect(await h.text()).toContain("engram twin held edit");
    await h.press("y");
    // The edit closes the request as edited and opens the next, on its new version.
    let text = await h.text();
    expect(text).toContain("edited");
    await h.focusField("requests");
    await h.press("[B");
    text = await h.text();
    expect(text).toContain("In my words: the wiki");
    expect(text).toContain("Release lets it leave");
    await h.focusField("refusal");
    await h.type("not for sam yet");
    await pressOn(h, "reject");
    expect(h.overlay()).toBe("confirm");
    text = await h.text();
    expect(text).toContain("engram twin held decline");
    expect(text).toContain("refusal, never your reason");
    await h.press("y");
    const given = await delivered();
    expect(given).toContain(twinRefusal("person:dana", "person:sam"));
    expect(given).not.toContain("not for sam yet");
    await h.quit();
  });
});

// Card TW18's fix pass: an ask whose answer is held for dana's review is no
// ask waiting for an answer; Answer an ask lists it apart, never to pick.
describe("an ask awaiting review on Answer an ask", () => {
  it("is listed apart, with where to release it, and is never picked to answer", async () => {
    const { h, readId } = await seed();
    h.app.openCommand(command("twin answer") as never, {});
    await h.app.settled();
    expect(h.screen()).toBe("twin-answer");
    await pressOn(h, "button:asks");
    const text = await h.text();
    expect(text).toContain("no ask of your twin waits for an answer.");
    expect(text).toContain("1 awaiting your review, not to be answered again:");
    expect(text).toContain(readId);
    expect(text).toContain("Held answers (the queue, Q)");
    const screen = h.app.top() as unknown as TwinAnswerScreen;
    expect(screen.asks()).toEqual([]);
    expect(screen.awaiting().map((a) => a.read_id)).toEqual([readId]);
    expect(screen.stops().map((s) => s.id)).not.toContain("asks");
    await h.quit();
  });
});
