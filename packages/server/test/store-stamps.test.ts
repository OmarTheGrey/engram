// Card GV59d3 (ADR 0077) on the product's opener: openWorkspace asks its store
// for stamps and nothing else does; an operator turns them off; a server
// leaves the rechecks to its background passes, which read a store whole at
// least every ten minutes; a read asked for a full check makes one; and an
// edit made outside Engram is in the very next read, on another process too.
import { mkdirSync, mkdtempSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CONTENT_FILES, createFilesAdapter } from "@engram/adapters";
import { type Actor, missedEdits } from "@engram/core";
import { afterEach, describe, expect, it } from "vitest";
import {
  ADOPTION_INTERVAL_MS,
  createApp,
  type LocalWorkspace,
  openStore,
  openWorkspace,
  RECHECK_MS,
  STORE_STAMPS_ENV,
  type WorkspaceOptions,
} from "../src/index.ts";

const dana: Actor = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana"],
  source: "user",
};
const undo: (() => void)[] = [];
afterEach(() => {
  for (const f of undo.splice(0).reverse()) f();
});

function home() {
  const dir = mkdtempSync(join(tmpdir(), "engram-stamps-"));
  undo.push(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  const root = join(dir, "memory");
  mkdirSync(root);
  return { dir, root };
}
let n = 0;
function open(at: { dir: string; root: string }, over: Partial<WorkspaceOptions> = {}) {
  const ws = openWorkspace({
    store: "files",
    root: at.root,
    owner: "dana",
    db: join(at.dir, "engram.db"),
    cwd: at.dir,
    home: at.dir,
    env: {},
    newId: () => `01920000-0000-7000-8000-${String(++n).padStart(12, "0")}`,
    ...over,
  });
  undo.push(() => ws.close());
  return ws;
}
async function read(ws: LocalWorkspace, body: object = {}, now = "2027-06-01T12:00:00Z") {
  const app = createApp(ws, { port: 7313, now: () => now, auth: { mode: "insecure-loopback" } });
  const res = await app.request("http://127.0.0.1:7313/api/v1/read", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ actor: dana, ...body }),
  });
  const text = await res.text();
  expect(res.status, text).toBe(200);
  return JSON.parse(text) as {
    items: { content: string }[];
    sync: { adoption: { listed: number; unchanged: number; allowed: number } } | null;
  };
}
/** More files than are read before every read, so stamps are what the system says of them. */
const MANY = CONTENT_FILES + 100;
/** Files whose changes settled long ago cannot be made, so these wait for the ones just written. */
const settle = () => new Promise((done) => setTimeout(done, 2_200));

describe("stamps are the opener's alone", () => {
  it("asks for them by default, and not when told, by an option or by the operator", () => {
    const at = home();
    expect(open(at).store?.adapter.survey).toBeTypeOf("function");
    expect(open(at, { storeCheck: "list" }).store?.adapter.survey).toBeUndefined();
    expect(open(at, { env: { [STORE_STAMPS_ENV]: "off" } }).store?.adapter.survey).toBeTypeOf(
      "function",
    );
    expect(() => open(at, { env: { [STORE_STAMPS_ENV]: "maybe" } })).toThrow(/on or off/);
    // A store opened by anyone else, a benchmark or a condition, is listed whole.
    const flags = { store: "files", root: at.root, owner: "dana" };
    expect(openStore(flags, (p) => p).adapter.survey).toBeUndefined();
    expect(createFilesAdapter({ root: at.root, owner: "dana" }).survey).toBeUndefined();
  });

  // The lead's rule for the leak ADR 0077 states: a reader who may not see the
  // store's scope can time that a file of it changed since the last read.
  it("does not ask under noninterference: every read lists the store whole", () => {
    const at = home();
    const ws = open(at, { responses: { noninterference: true } });
    expect(ws.store?.adapter.survey).toBeUndefined();
    const off = { [STORE_STAMPS_ENV]: "off" };
    const both = open(at, { responses: { noninterference: true }, env: off });
    expect(both.store?.adapter.survey).toBeUndefined();
  });

  it("with stamps off gives every file no stamp, and the same answers", async () => {
    const at = home();
    writeFileSync(join(at.root, "note.md"), "The release freeze starts on Friday.");
    const ws = open(at, { env: { [STORE_STAMPS_ENV]: "off" } });
    expect((await read(ws, { text: "freeze" })).items).toHaveLength(1);
    const survey = await ws.store?.adapter.survey?.();
    expect(survey?.units.map((u) => u.stamp)).toEqual([null]);
  });
});

describe("an edit made outside Engram", () => {
  it("is in the next read, of this process and of another, size and time put back or not", async () => {
    const at = home();
    const path = join(at.root, "note.md");
    for (let i = 1; i < MANY; i++)
      writeFileSync(join(at.root, `other-${i}.md`), `Other note ${i}.`);
    writeFileSync(path, "The queue drains at noon.");
    await settle();
    const one = open(at);
    const two = open(at);
    expect((await read(one, { text: "noon" })).items).toHaveLength(1);
    expect((await read(two, { text: "noon" })).items).toHaveLength(1);
    const { atime, mtime } = statSync(path);
    writeFileSync(path, "The queue drains at nine.");
    utimesSync(path, atime, mtime);
    for (const ws of [two, one]) {
      const r = await read(ws, { text: "queue" });
      expect(r.items.map((i) => i.content)).toEqual(["The queue drains at nine."]);
      expect(r.sync?.adoption.listed).toBe(MANY);
    }
    rmSync(path);
    for (const ws of [one, two]) expect((await read(ws, { text: "queue" })).items).toEqual([]);
    expect(missedEdits(one.deps.db)).toBe(0);
  }, 30_000);
});

describe("rechecks", () => {
  /** A workspace whose store counts the files each read of the survey asks for. */
  function watched(ws: LocalWorkspace) {
    const adapter = ws.store?.adapter as NonNullable<LocalWorkspace["store"]>["adapter"];
    const survey = adapter.survey?.bind(adapter);
    const reads: number[] = [];
    adapter.survey = async () => {
      const s = await survey?.();
      if (s === undefined) return undefined;
      return {
        ...s,
        read: (keys) => {
          reads.push(keys.length);
          return s.read(keys);
        },
      };
    };
    return reads;
  }

  it("are a server's background passes', every file within ten minutes; its reads make none", async () => {
    const at = home();
    for (let i = 0; i < MANY; i++) writeFileSync(join(at.root, `note-${i}.md`), `Note ${i}.`);
    await settle();
    let now = Date.parse("2027-06-01T12:00:00Z");
    const clock = () => new Date(now).toISOString();
    const ws = open(at, {
      adoption: {
        now: clock,
        clock: { now: () => now, every: () => () => undefined },
      },
    });
    const reads = watched(ws);
    ws.open();
    await ws.adoption?.tick();
    // The second pass learns what the first adopted, if it did not already.
    await ws.adoption?.tick();
    reads.length = 0;
    await read(ws, { text: "note" }, clock());
    expect(reads).toEqual([]);
    let last = now;
    let longest = 0;
    for (let pass = 0; pass < 25; pass++) {
      now += ADOPTION_INTERVAL_MS;
      reads.length = 0;
      await ws.adoption?.tick();
      if (reads.reduce((a, b) => a + b, 0) === MANY) {
        longest = Math.max(longest, now - last);
        last = now;
      } else expect(reads).toEqual([]);
    }
    expect(longest).toBeGreaterThan(0);
    expect(longest).toBeLessThanOrEqual(RECHECK_MS);
  }, 60_000);

  it("are asked for by a read's full_check, which reads every file once", async () => {
    const at = home();
    for (let i = 0; i < MANY; i++) writeFileSync(join(at.root, `note-${i}.md`), `Note ${i}.`);
    await settle();
    const ws = open(at);
    const reads = watched(ws);
    await read(ws, { text: "note" });
    reads.length = 0;
    await read(ws, { text: "note" });
    const share = reads.reduce((a, b) => a + b, 0);
    expect(share).toBeGreaterThan(0);
    expect(share).toBeLessThan(MANY);
    reads.length = 0;
    const r = await read(ws, { text: "note", full_check: true });
    expect(reads).toEqual([MANY]);
    expect(r.sync?.adoption).toMatchObject({ listed: MANY, unchanged: MANY });
  }, 30_000);

  it("are not believed past a day by a one-shot command, which says so before it reads", async () => {
    const at = home();
    for (let i = 0; i < MANY; i++) writeFileSync(join(at.root, `note-${i}.md`), `Note ${i}.`);
    await settle();
    const said: string[] = [];
    let reads: number[] = [];
    const command = async (now: string, body: object = {}) => {
      said.length = 0;
      const ws = open(at, {
        say: (line) => {
          expect(reads, "said before the first file is read").toEqual([]);
          said.push(line);
        },
      });
      reads = watched(ws);
      await read(ws, { text: "note", ...body }, now);
      return { said: [...said], read: reads.reduce((a, b) => a + b, 0) };
    };
    const first = await command("2027-06-01T12:00:00Z");
    expect(first.said).toEqual([expect.stringContaining("nothing is remembered of it yet")]);
    const within = await command("2027-06-02T11:59:59Z");
    expect(within.said).toEqual([]);
    expect(within.read).toBeLessThan(MANY);
    const day = await command("2027-06-02T12:00:00Z");
    expect(day.said).toEqual([
      expect.stringMatching(
        /^engram: reading every file of the store \(1,\d{3}\), as it does once a day;/,
      ),
    ]);
    expect(day.read).toBe(MANY);
    expect((await command("2027-06-02T13:00:00Z")).said).toEqual([]);
    const asked = await command("2027-06-02T13:01:00Z", { full_check: true });
    expect(asked.said).toHaveLength(1);
  }, 60_000);
});
