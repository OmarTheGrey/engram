// Card GV59d3 in pi: `/engram-full-check` reads every file of the store and
// adopts what it finds, as the store's owner and through the gate, and each
// decision is mirrored into the session. A command, not a tool.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Actor, allEvents, type MemoryEvent } from "@engram/core";
import { openWorkspace } from "@engram/server";
import { afterAll, describe, expect, it } from "vitest";
import { FULL_CHECK_COMMAND, registerFullCheck, runFullCheck } from "../../src/full-check.ts";

const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});
const person = (name: string): Actor => ({
  id: `person:${name}`,
  level: "person",
  memberships: [`person:${name}`],
});

function session(actor: Actor) {
  const dir = mkdtempSync(join(tmpdir(), "engram-gv59d3-pi-"));
  dirs.push(dir);
  const root = join(dir, "memory");
  mkdirSync(root);
  let n = 0;
  const workspace = openWorkspace({
    cwd: dir,
    home: dir,
    env: {},
    newId: () => `01990000-0000-7000-8000-${String(++n).padStart(12, "0")}`,
    requireStore: true,
    root,
    owner: "dana",
    db: ":memory:",
  });
  workspace.open();
  const mirrored: MemoryEvent[] = [];
  const told: string[] = [];
  const deps = {
    workspace,
    actor,
    mirror: (e: MemoryEvent) => mirrored.push(e),
    now: () => "2027-06-01T12:00:00Z",
  };
  const ctx = { ui: { notify: (m: string) => told.push(m) } } as never;
  return { root, workspace, deps, ctx, mirrored, told };
}

describe("/engram-full-check", () => {
  it("adopts what the owner's files hold, mirrors each decision, and says what it found", async () => {
    const s = session(person("dana"));
    writeFileSync(join(s.root, "a.md"), "The first note.");
    writeFileSync(join(s.root, "b.md"), "The second note.");
    const said = await runFullCheck(s.deps, s.ctx);
    expect(said).toContain("2 memories: 2 changed and taken in, 0 refused by policy, 0 gone");
    expect(s.told).toEqual([said]);
    expect(s.mirrored).toHaveLength(2);
    expect(s.mirrored).toEqual(allEvents(s.workspace.deps.db));
    s.mirrored.length = 0;
    expect(await runFullCheck(s.deps, s.ctx)).toContain("2 memories: nothing had changed");
    expect(s.mirrored).toEqual([]);
    s.workspace.close();
  });

  it("tells a person whose store it is not that it was read, and no count", async () => {
    const s = session(person("eve"));
    writeFileSync(join(s.root, "a.md"), "Dana's note.");
    expect(await runFullCheck(s.deps, s.ctx)).toBe("Every file of the store was read");
    s.workspace.close();
  });

  it("is a command", () => {
    const names: string[] = [];
    const s = session(person("dana"));
    registerFullCheck({ registerCommand: (name: string) => names.push(name) } as never, s.deps);
    expect(names).toEqual([FULL_CHECK_COMMAND]);
    s.workspace.close();
  });
});
