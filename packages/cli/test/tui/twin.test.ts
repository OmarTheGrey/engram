// Card TW10 in the terminal interface: the twin profile screen. `engram twin
// profile` read as the person shows their twin by facet, confirmed apart
// from guessed, each line with its source and who can read it (asked of the
// plane with `engram who-can-read`, which appends nothing); on a line of
// their own the person corrects (e: `engram write --content --facet --key`, card TW7's
// keyed write), retires (x: `engram read --item`, then `engram write
// --file` with its next version retired), confirms a guess (m: `engram twin
// confirm`, card TW8) and withholds (w: `engram withhold set --item`, card
// TW11), each its plain command asked about before it runs and decided by
// the plane, the profile read again after. The same command lines run plain
// from the same state give the same exit codes. A grantee's screen shows only
// what was granted to it, with no act offered.

import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { Actor, Grant, MemoryItem } from "@engram/core";
import { openWorkspace } from "@engram/server";
import { describe, expect, it } from "vitest";
import { ownTemp } from "../../../../scripts/test/own-temp.ts";
import { command } from "../../src/registry.ts";
import { type Io, run } from "../../src/run.ts";
import { HOME, NOW, REPO, tempDir, testId } from "../helpers.ts";
import { type Harness, startHarness } from "./harness.ts";

const TWIN = join(REPO, "packages/pi-package/profiles/twin.yaml");
const id = (n: number) => `01990000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const [DOMAINS, CURRENT, WORKS_WITH, MEETINGS, REGISTER] = [1, 2, 3, 4, 5].map(id) as [
  string,
  string,
  string,
  string,
  string,
];
const toSam: Grant = {
  to: "person:sam",
  class: "semantic",
  mode: "read",
  expires: "2026-12-31T00:00:00Z",
};

const fact = (
  n: number,
  facet: string,
  key: string,
  value: string,
  kind: "user" | "model",
  grants: Grant[] = [],
): MemoryItem =>
  ({
    id: id(n),
    class: "semantic",
    scope: "person:dana",
    owner: "person:dana",
    content: { facet, key, value },
    provenance: {
      kind,
      ref: "fixture/tw10",
      hash: `sha256:${"0".repeat(64)}`,
      actor: "person:dana",
      ...(kind === "model" ? { model: "scripted/agent" } : {}),
    },
    confidence: 0.9,
    valid_from: "2026-10-01T00:00:00Z",
    valid_to: null,
    ttl: null,
    grants,
    version: 1,
    lineage: [],
    status: "active",
    store_ref: null,
    schema_version: 1,
  }) as MemoryItem;

/**
 * Dana's workspace, as the TUI opens it (her memory folder and the log):
 * her facts, two granted to sam, and one guess her agent wrote, each written
 * through the plane.
 */
async function seed(dir: string, extra: MemoryItem[] = []) {
  mkdirSync(join(dir, "mem"), { recursive: true });
  let n = 0;
  const workspace = openWorkspace({
    root: "mem",
    owner: "dana",
    db: "engram.db",
    policy: TWIN,
    cwd: dir,
    home: dir,
    env: {},
    newId: () => id(900 + ++n),
  });
  workspace.open();
  const dana: Actor = {
    id: "person:dana",
    level: "person",
    memberships: ["person:dana"],
    source: "user",
  };
  const at = "2026-10-20T00:00:00Z";
  const writes: [MemoryItem, Actor][] = [
    [fact(1, "expertise", "domains", "release engineering", "user", [toSam]), dana],
    [fact(2, "projects", "current", "the Q4 change freeze", "user"), dana],
    [fact(3, "people", "works_with", "Lee, on the release train", "user", [toSam]), dana],
    [fact(4, "preferences", "meetings", "mornings", "user"), dana],
    [fact(5, "tone", "register", "plain and brief", "model"), { ...dana, source: "model" }],
  ];
  for (const [item, actor] of [...writes, ...extra.map((i): [MemoryItem, Actor] => [i, dana])]) {
    const r = await workspace.plane.write(actor, item, at);
    if (r.event.decision !== "allow") throw new Error(`seed ${item.id}: ${r.event.reason}`);
  }
  workspace.close();
}

/**
 * The retire folders in the test's own temporary folder now: the screen leaves
 * none behind (fix pass, 2). The folder is the test's alone (ownTemp), so what
 * another process or another test makes meanwhile is not counted (card GV54,
 * item 14).
 */
const retireFolders = (temp: string) =>
  readdirSync(temp).filter((f) => f.startsWith("engram-tui-retire-"));

/** A write of a new version of a seeded item by dana, through the plane, as another surface would. */
async function moveOn(dir: string, n: number, value: string) {
  let k = 0;
  const workspace = openWorkspace({
    root: "mem",
    owner: "dana",
    db: "engram.db",
    policy: TWIN,
    cwd: dir,
    home: dir,
    env: {},
    newId: () => id(950 + ++k),
  });
  workspace.open();
  const was = fact(n, "projects", "current", "the Q4 change freeze", "user");
  const r = await workspace.plane.write(
    { id: "person:dana", level: "person", memberships: ["person:dana"], source: "user" },
    {
      ...was,
      version: 2,
      content: { facet: "projects", key: "current", value },
    } as MemoryItem,
    "2026-10-21T00:00:00Z",
  );
  workspace.close();
  if (r.event.decision !== "allow") throw new Error(`move on: ${r.event.reason}`);
}

/** Answers a confirmation the router asks, if it asked one (a read with a store folder asks once). */
async function yesIfAsked(h: Harness) {
  if (h.overlay() === "confirm") await h.press("y");
}

function io(cwd: string, ids: { n: number }): Io {
  return {
    out: () => undefined,
    err: () => undefined,
    cwd,
    home: HOME,
    now: () => NOW,
    newId: () => testId(++ids.n),
    env: {},
    nodeVersion: process.versions.node,
    repo: REPO,
  };
}

/** Moves the profile screen's selection to the line of `itemId`. */
async function select(h: Harness, itemId: string) {
  await h.focusField("lines");
  for (let i = 0; i < 10; i++) await h.press("k");
  for (let i = 0; i < 20 && !(await h.text()).includes(`selected ${itemId}`); i++)
    await h.press("j");
  expect(await h.text()).toContain(`selected ${itemId}`);
}

describe("the twin profile screen (card TW10)", () => {
  it("reads dana's twin with each line's source and readers; she corrects, retires, confirms and withholds, each its plain command", async () => {
    const temp = ownTemp();
    const dir = await tempDir();
    await seed(dir);
    const ids = { n: 100 };
    const h = await startHarness({
      cwd: dir,
      home: dir,
      columns: 120,
      rows: 48,
      given: { owner: "dana", root: "mem", db: "engram.db", policy: TWIN },
      newId: () => testId(++ids.n),
    });
    h.app.openCommand(command("twin profile") as never, {}, []);
    await h.app.settled();
    expect(h.screen()).toBe("profile");
    await h.press("\r");
    await yesIfAsked(h);
    let text = await h.text();
    expect(text).toContain("Your twin");
    expect(text).toContain("5 lines: 4 confirmed, 1 guessed, 0 notes");
    expect(text).toContain("meetings: mornings");
    expect(text).toContain("register: plain and brief");
    // Each line's source, and who can read it as the plane answered.
    expect(text).toContain("your own words");
    expect(text).toContain("the twin's guess");
    expect(text).toContain("person:sam (grant until 2026-12-31T00:00:00Z)");
    expect(text).toContain("only you");
    expect(text).toContain("read by person:sam: 2 lines");

    // e: correct the selected fact, a keyed write.
    await select(h, MEETINGS);
    expect(await h.text()).toContain("e correct");
    await h.press("e");
    expect(h.focused()).toBe("value");
    await h.type("afternoons");
    await h.press("\r");
    expect(h.overlay()).toBe("confirm");
    expect(await h.text()).toContain("engram write --content afternoons --facet preferences --key");
    await h.press("y");
    text = await h.text();
    expect(text).toContain("meetings: afternoons");
    expect(text).not.toContain("meetings: mornings");
    expect(text).toContain("correct: allow");

    // x: retire, its next version written through engram write --file. Cancelled first: no folder made.
    await select(h, CURRENT);
    await h.press("x");
    expect(h.overlay()).toBe("confirm");
    await h.press("n");
    expect(retireFolders(temp)).toEqual([]);
    await h.press("x");
    expect(h.overlay()).toBe("confirm");
    expect(await h.text()).toContain("cannot be undone");
    await h.press("y");
    text = await h.text();
    expect(text).not.toContain("current: the Q4 change freeze");
    expect(text).toContain("retire: allow");

    // m: confirm the twin's guess as her own.
    await select(h, REGISTER);
    await h.press("m");
    expect(h.overlay()).toBe("confirm");
    await h.press("y");
    text = await h.text();
    expect(text).toContain("confirm: allow");
    expect(text).toContain(`confirms the twin's guess ${REGISTER}`);
    expect(text).toContain("4 lines: 4 confirmed, 0 guessed");

    // w: withhold a granted fact; sam no longer reads it.
    await select(h, WORKS_WITH);
    await h.press("w");
    expect(h.overlay()).toBe("confirm");
    await h.press("y");
    text = await h.text();
    expect(text).toContain("withhold: allow");
    expect(text).toContain("withheld");
    expect(text).toContain("read by person:sam: 1 line");

    const ran = h.ran();
    await h.quit();
    expect(ran.map((a) => a.slice(0, 2).join(" "))).toEqual([
      "twin profile",
      "write --content",
      "twin profile",
      "read --item",
      "write --file",
      "twin profile",
      "twin confirm",
      "twin profile",
      "withhold set",
      "twin profile",
    ]);
    expect(ran[1]?.slice(0, 7)).toEqual([
      "write",
      "--content",
      "afternoons",
      "--facet",
      "preferences",
      "--key",
      "meetings",
    ]);
    expect(ran[3]?.slice(0, 3)).toEqual(["read", "--item", CURRENT]);
    // The file the write named is gone with its folder once the write ran (fix pass, 2).
    const file = ran[4]?.[2] as string;
    expect(existsSync(file)).toBe(false);
    expect(dirname(dirname(file))).toBe(temp);
    expect(existsSync(dirname(file))).toBe(false);
    expect(retireFolders(temp)).toEqual([]);
    // What it held is what the write sent: the item's next version, retired.
    const sent = h.app.results
      .find((r) => r.argv[1] === "--file")
      ?.calls.find((c) => c.path.endsWith("/items"))?.request as { item: MemoryItem } | undefined;
    expect(sent?.item).toMatchObject({ id: CURRENT, status: "retired", version: 2 });
    expect(ran[6]?.slice(0, 3)).toEqual(["twin", "confirm", REGISTER]);
    expect(ran[8]?.slice(0, 4)).toEqual(["withhold", "set", "--item", WORKS_WITH]);

    // The same command lines, plain, from the same state: the same exit codes in order.
    rmSync(join(dir, "engram.db"), { force: true });
    rmSync(join(dir, "mem"), { recursive: true, force: true });
    await seed(dir);
    const plainIds = { n: 100 };
    const codes: number[] = [];
    // The retire's file, made again for the plain run, and removed after it.
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(sent?.item));
    for (const argv of ran) codes.push(await run([...argv], io(dir, plainIds)));
    rmSync(dirname(file), { recursive: true, force: true });
    expect(codes).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);

    // Sam, a grantee: only the fact granted to him and not held back, and no act.
    const s = await startHarness({
      cwd: dir,
      home: dir,
      columns: 120,
      rows: 40,
      given: { as: "person:sam", member: ["person:sam"], db: "engram.db", policy: TWIN },
    });
    s.app.openCommand(command("twin profile") as never, { person: "person:dana" }, []);
    await s.app.settled();
    await s.press("\r");
    await yesIfAsked(s);
    text = await s.text();
    expect(text).toContain("person:dana's twin, as you may see it");
    expect(text).toContain("domains: release engineering");
    expect(text).toContain(`selected ${DOMAINS}`);
    expect(text).not.toContain("works_with");
    expect(text).not.toContain("meetings");
    expect(text).toContain("1 line: 1 confirmed");
    expect(text).not.toContain("e correct");
    await s.press("x");
    expect(s.overlay()).toBeUndefined();
    await s.quit();
  });

  it("draws a grantee's name and the plane's other words with no terminal sequence in them (fix pass, 1)", async () => {
    const dir = await tempDir();
    const evil = "person:\x1b]0;PWNED-GRANT\x1b\\lee\x1b[31m";
    await seed(dir, [
      fact(6, "identity", "role", "release manager", "user", [{ ...toSam, to: evil }]),
    ]);
    const h = await startHarness({
      cwd: dir,
      home: dir,
      columns: 120,
      rows: 48,
      given: { owner: "dana", root: "mem", db: "engram.db", policy: TWIN },
    });
    const titles: string[] = [];
    h.xt.onTitleChange((t) => titles.push(t));
    const written: string[] = [];
    const write = h.term.write.bind(h.term);
    h.term.write = (d: string) => {
      written.push(d);
      write(d);
    };
    h.app.openCommand(command("twin profile") as never, {}, []);
    await h.app.settled();
    await h.press("\r");
    await yesIfAsked(h);
    const text = await h.text();
    // The sequence is removed whole (layout.ts's clean), its visible letters kept.
    expect(text).toContain("read by person:lee: 1 line");
    expect(titles.filter((t) => t.includes("PWNED"))).toEqual([]);
    expect(written.join("").includes("\x1b]0;PWNED")).toBe(false);
    await h.quit();
  });

  it("refuses a stale retire: the item changed since the screen read it, and nothing is written (fix pass, 3)", async () => {
    const shared = tmpdir();
    const temp = ownTemp();
    // Another process that retires meanwhile, in the temporary folder both would share.
    const made = mkdtempSync(join(shared, "engram-tui-retire-"));
    const dir = await tempDir();
    await seed(dir);
    const h = await startHarness({
      cwd: dir,
      home: dir,
      columns: 120,
      rows: 48,
      given: { owner: "dana", root: "mem", db: "engram.db", policy: TWIN },
    });
    h.app.openCommand(command("twin profile") as never, {}, []);
    await h.app.settled();
    await h.press("\r");
    await yesIfAsked(h);
    // Another surface writes a new version after the screen read it.
    await moveOn(dir, 2, "the Q1 release plan");
    await select(h, CURRENT);
    await h.press("x");
    await h.press("y");
    const text = await h.text();
    expect(text).toContain("changed since you read it (version 2 now, 1 shown)");
    expect(h.ran().map((a) => a.slice(0, 2).join(" "))).toEqual(["twin profile", "read --item"]);
    expect(retireFolders(temp)).toEqual([]);
    rmSync(made, { recursive: true });
    await h.quit();
  });

  it("offers no act on a profile read as of another time (fix pass, 4)", async () => {
    const dir = await tempDir();
    await seed(dir);
    const h = await startHarness({
      cwd: dir,
      home: dir,
      columns: 120,
      rows: 48,
      given: { owner: "dana", root: "mem", db: "engram.db", policy: TWIN },
    });
    h.app.openCommand(command("twin profile") as never, { at: "2026-10-21T00:00:00Z" }, []);
    await h.app.settled();
    await h.press("\r");
    await yesIfAsked(h);
    expect(await h.text()).toContain("as of 2026-10-21T00:00:00");
    await select(h, CURRENT);
    for (const key of ["x", "m", "w", "e"]) {
      await h.press(key);
      expect(h.overlay(), key).toBeUndefined();
    }
    expect(await h.text()).toContain("no act on a profile read as of another time");
    expect(h.ran().map((a) => a.slice(0, 2).join(" "))).toEqual(["twin profile"]);
    await h.quit();
  });
});
