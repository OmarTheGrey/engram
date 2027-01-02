// Card GV59d3 in pi: `/engram-full-check` reads every file of the store and
// adopts what it finds, as the store's owner and through the gate, and each
// decision is mirrored into the session. A command, not a tool.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type Actor, allEvents, loadPreset, type MemoryEvent, type Policy } from "@engram/core";
import { openWorkspace } from "@engram/server";
import { afterAll, describe, expect, it } from "vitest";
import { tempFolder } from "../../../../scripts/test/temp.ts";
import {
  FULL_CHECK_COMMAND,
  REFUSED_STATUS,
  registerFullCheck,
  runFullCheck,
} from "../../src/full-check.ts";

const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});
const person = (name: string): Actor => ({
  id: `person:${name}`,
  level: "person",
  memberships: [`person:${name}`],
});

function session(actor: Actor, guards?: Policy["content_guards"]) {
  const dir = tempFolder("engram-gv59d3-pi-");
  dirs.push(dir);
  const root = join(dir, "memory");
  mkdirSync(root);
  let n = 0;
  const policy = join(dir, "policy.yaml");
  if (guards !== undefined)
    writeFileSync(policy, JSON.stringify({ ...loadPreset("medium"), content_guards: guards }));
  const workspace = openWorkspace({
    ...(guards === undefined ? {} : { policy }),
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
  const status = new Map<string, string | undefined>();
  const ui = {
    notify: (m: string) => told.push(m),
    setStatus: (key: string, text: string | undefined) => status.set(key, text),
  };
  return { root, workspace, deps, ctx: { ui } as never, mirrored, told, status };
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

  // Card GV54, item 20: what the policy keeps out stays told, in the footer
  // by count and rule alone, until the file is mended.
  it("keeps a refused file in the footer until it is taken in", async () => {
    const s = session(person("dana"), { secrets: "block" });
    const file = join(s.root, "a.md");
    writeFileSync(file, "pushes with ghp_a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8");
    writeFileSync(join(s.root, "b.md"), "The second note.");
    const first = await runFullCheck(s.deps, s.ctx);
    expect(first).toContain("1 changed and taken in, 1 refused by policy");
    for (let n = 0; n < 2; n++) {
      const line = s.status.get(REFUSED_STATUS);
      expect(line).toBe(
        "engram: 1 record of the memory store was refused when last judged: 1 under engram/write/secret; until its content changes and it is judged again, memory holds an earlier version or none",
      );
      expect(await runFullCheck(s.deps, s.ctx)).toContain(
        "nothing had changed; 1 refused when last judged, and not judged again until changed",
      );
    }
    expect(s.mirrored.filter((e) => e.decision === "deny")).toHaveLength(1);
    writeFileSync(file, "pushes with a deploy key, kept apart");
    expect(await runFullCheck(s.deps, s.ctx)).toContain("1 changed and taken in, 0 refused");
    expect(s.status.get(REFUSED_STATUS)).toBeUndefined();
    s.workspace.close();
  });

  it("tells a person whose store it is not that it was read, and no count", async () => {
    const s = session(person("eve"));
    writeFileSync(join(s.root, "a.md"), "Dana's note.");
    expect(await runFullCheck(s.deps, s.ctx)).toBe("Every file of the store was read");
    expect(s.status.size).toBe(0);
    s.workspace.close();
  });

  it("tells the owner in a role context no count either, whose session shows none of that scope", async () => {
    const role: Actor = { id: "person:dana", level: "role", memberships: ["role:lead"] };
    const s = session(role, { secrets: "block" });
    writeFileSync(join(s.root, "a.md"), "pushes with ghp_a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8");
    expect(await runFullCheck(s.deps, s.ctx)).toBe("Every file of the store was read");
    expect(s.status.size).toBe(0);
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
