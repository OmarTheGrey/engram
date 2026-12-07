// Card TW8 in the terminal interface (its review, finding 9): the profile
// screen's Confirm a guess names the guess it would confirm, its words beside
// its id, g picks the next of the twin's guesses, and the button opens
// `engram twin confirm` on the one picked, which the person then runs.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createFakeAdapter } from "@engram/adapters";
import { createPlane, type MemoryItem, migrate, openSqlite, parsePolicy } from "@engram/core";
import { describe, expect, it } from "vitest";
import { command } from "../../src/registry.ts";
import { REPO, tempDir } from "../helpers.ts";
import { startHarness } from "./harness.ts";

const TWIN = join(REPO, "packages/pi-package/profiles/twin.yaml");
const id = (n: number) => `01990000-0000-7000-8000-${String(n).padStart(12, "0")}`;

const guess = (n: number, value: string): MemoryItem =>
  ({
    id: id(n),
    class: "semantic",
    scope: "person:dana",
    owner: "person:dana",
    content: { facet: "preferences", key: `k${n}`, value },
    provenance: {
      kind: "model",
      ref: "session/1",
      hash: `sha256:${"0".repeat(64)}`,
      actor: "person:dana",
      model: "scripted/agent",
    },
    confidence: 0.7,
    valid_from: "2026-10-01T00:00:00Z",
    valid_to: null,
    ttl: null,
    grants: [],
    version: 1,
    lineage: [],
    status: "active",
    store_ref: null,
    schema_version: 1,
  }) as MemoryItem;

describe("the profile screen's Confirm a guess (card TW8)", () => {
  it("names the guess's words beside its id, g picks the next, and the button opens twin confirm on it", async () => {
    const dir = await tempDir();
    const db = openSqlite(join(dir, "engram.db"));
    migrate(db);
    let n = 0;
    const plane = createPlane({
      db,
      adapter: createFakeAdapter(),
      policy: parsePolicy(readFileSync(TWIN, "utf8"), "twin.yaml"),
      newId: () => id(900 + ++n),
    });
    const agent = {
      id: "person:dana",
      level: "person" as const,
      memberships: ["person:dana"],
      source: "model" as const,
    };
    await plane.write(agent, guess(1, "written updates"), "2026-10-20T00:00:00Z");
    await plane.write(agent, guess(2, "no meetings on Fridays"), "2026-10-20T00:00:00Z");
    db.close();
    const h = await startHarness({
      cwd: dir,
      home: dir,
      columns: 120,
      rows: 40,
      given: { owner: "dana", db: "engram.db", policy: TWIN },
    });
    h.app.openCommand(command("twin profile") as never, {}, []);
    await h.app.settled();
    await h.press("\r");
    if (h.overlay() === "confirm") await h.press("y");
    let text = await h.text();
    expect(text).toContain(`guess 1 of 2: k1: written updates (${id(1)}); g picks the next`);
    await h.press("g");
    text = await h.text();
    expect(text).toContain(`guess 2 of 2: k2: no meetings on Fridays (${id(2)})`);
    await h.focusField("button:confirm");
    await h.press("\r");
    expect(h.screen()).toBe("form");
    expect(await h.text()).toContain(id(2));
    await h.quit();
  });
});
