// Card GV8: timing parity at the served route. POST /guard over `engram
// serve`'s app in process, a files store configured with its background
// adoption (card GV1), on SQLite and embedded Postgres: over pairs of
// workspaces that differ only in hidden items, the asker's guard answers the
// same bytes, and the request runs the same statements, reads the same rows
// and makes the same calls on the store (no adoption, no sweep and no listing
// on the request path grows with what is hidden).
//
// The pair. Both workspaces hold one shared history, written through the
// served plane: the asker's own items, a colleague's items in a team the
// asker is in, the colleague's person items granted to the asker (live and
// ended), one of them withheld when the case says so, and the store's own
// memory (the Claude Code memory fixture), adopted by one pass of the
// background loop. Workspace B then adds hidden items by others, through the
// plane and so into the files store too (another person's scope, a team the
// asker is not in, the colleague's own scope without a grant to the asker),
// some withheld by their owners when the shared history marked the log, and
// memories written straight into the store's folder that no pass adopts.
// The asker's guards then run on both: on a cold principal snapshot, on a
// warm one, and after one more hidden write lands in both.
//
// The plane is built both as every served one is since card GV67, on the text
// index, and as engram serve --retrieval store builds it.
//
// What is outside parity, stated (docs/tasks/GV8.md): the store's own search
// on a plain read, and the files store's search when a guard uses it (under
// --retrieval store), scan what the folder holds; their work is the store's,
// not counted. What
// is counted is the plane's: statements, rows and transactions on the log's
// handle, and the calls the plane makes on the store.
import { copyFile, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createFilesAdapter } from "@engram/adapters";
import {
  type Actor,
  type Adapter,
  type Grant,
  loadPreset,
  type MemoryItem,
  migrate,
} from "@engram/core";
import fc from "fast-check";
import { afterAll, describe, expect, test } from "vitest";
import { countingDb } from "../../core/bench/count.ts";
import { type Backend, forEachBackend } from "../../core/test/db/backends.ts";
import { seedFor } from "../../core/test/generators.ts";
import { createApp } from "../src/app.ts";
import { type AdoptionClock, workspaceOf } from "../src/workspace.ts";

const RUNS = Number(process.env.ENGRAM_TIMING_PARITY_ROUTE_RUNS ?? 12);
const NOW = "2026-12-20T12:00:00.000Z";
const T_SHARED = "2026-12-01T00:00:00.000Z";
const T_HIDDEN = "2026-12-10T00:00:00.000Z";
const LIVE = "2027-06-01T00:00:00.000Z";
const ENDED = "2026-12-05T00:00:00.000Z";
const WORDS = ["release", "freeze", "deploy", "budget"] as const;
const MEMORY_DIR = resolve(
  fileURLToPath(import.meta.url),
  "../../../../fixtures/stores/claude-code-memory",
);

const hex = (n: number, w: number) => n.toString(16).padStart(w, "0");
const uuid = (space: number, n: number) => `0199${hex(space, 4)}-0000-7000-8000-${hex(n, 12)}`;

const person = (id: string, more: string[] = []): Actor => ({
  id,
  level: "person",
  memberships: [id, ...more],
  source: "user",
});
const DANA = "person:dana";
const SAM = person("person:sam", ["team:core"]);

const dirs: string[] = [];
afterAll(async () => {
  for (const dir of dirs) await rm(dir, { recursive: true, force: true });
});

type Status = MemoryItem["status"];
type SharedKind = "own" | "team" | "granted-live" | "granted-ended";
type HiddenScope = "person:zed" | "team:ops" | "person:dana";
interface Case {
  shared: { kind: SharedKind; status: Status; words: string[] }[];
  mark: boolean;
  hidden: { scope: HiddenScope; status: Status; words: string[]; withheld: boolean }[];
  /** Memories written straight into workspace B's folder, never adopted. */
  files: number;
  question: string[];
  k: number;
}

const arbWords = fc.uniqueArray(fc.constantFrom(...WORDS), { minLength: 1, maxLength: 3 });
const arbStatus = fc.constantFrom<Status>("active", "active", "candidate", "retired");
const arbCase: fc.Arbitrary<Case> = fc.record({
  shared: fc.array(
    fc.record({
      kind: fc.constantFrom<SharedKind>("own", "team", "granted-live", "granted-ended"),
      status: arbStatus,
      words: arbWords,
    }),
    { minLength: 1, maxLength: 6 },
  ),
  mark: fc.boolean(),
  hidden: fc.array(
    fc.record({
      scope: fc.constantFrom<HiddenScope>("person:zed", "team:ops", "person:dana"),
      status: arbStatus,
      words: arbWords,
      withheld: fc.boolean(),
    }),
    { minLength: 1, maxLength: 12 },
  ),
  files: fc.integer({ min: 0, max: 3 }),
  question: fc.uniqueArray(fc.constantFrom(...WORDS), { minLength: 1, maxLength: 2 }),
  k: fc.integer({ min: 1, max: 10 }),
});

function itemOf(
  id: string,
  scope: string,
  owner: string,
  over: { status: Status; words: string[]; grants?: Grant[] },
): MemoryItem {
  return {
    id,
    class: "semantic",
    scope,
    owner,
    content: `note ${id.slice(-4)}: ${over.words.join(" ")}`,
    provenance: { kind: "user", ref: "gv8/route", hash: `sha256:${"0".repeat(64)}`, actor: owner },
    confidence: 0.9,
    valid_from: "2026-10-01T00:00:00.000Z",
    valid_to: null,
    ttl: null,
    grants: over.grants ?? [],
    version: 1,
    lineage: [],
    status: over.status,
    store_ref: null,
    schema_version: 1,
  } as MemoryItem;
}

const grantTo = (to: string, expires: string): Grant => ({
  to,
  class: "semantic",
  mode: "read",
  expires,
});

/** A files store that counts the calls the plane makes on it; a fake around the real adapter. */
function instrumented(inner: Adapter) {
  const calls = { list: 0, search: 0, write: 0, read: 0 };
  const adapter: Adapter = {
    ...inner,
    list: (scope) => {
      calls.list++;
      return inner.list(scope);
    },
    write: (item) => {
      calls.write++;
      return inner.write(item);
    },
    read: (ref) => {
      calls.read++;
      return inner.read(ref);
    },
    ...(inner.search
      ? {
          search: (query: string, scopes: readonly string[]) => {
            calls.search++;
            return inner.search?.(query, scopes) ?? Promise.resolve([]);
          },
        }
      : {}),
  };
  return { adapter, calls };
}

/** A clock that never moves on its own, and an interval that never fires. */
const stillClock: AdoptionClock = { now: () => 0, every: () => () => undefined };

/** How the served plane finds a guard's candidates: the opener's default, or --retrieval store. */
type Retrieval = "index" | "store";

async function served(backend: Backend, retrieval: Retrieval) {
  const root = await mkdtemp(join(tmpdir(), "engram-gv8-"));
  dirs.push(root);
  await copyFile(
    join(MEMORY_DIR, "project_release_freeze.md"),
    join(root, "project_release_freeze.md"),
  );
  const raw = backend.open();
  migrate(raw);
  const counter = countingDb(raw);
  const files = createFilesAdapter({
    root,
    owner: "dana",
    importValidFrom: "2026-10-01T00:00:00.000Z",
  });
  const { adapter, calls } = instrumented(files);
  const ids = { next: (): string => "" };
  const workspace = workspaceOf(
    {
      db: counter.db,
      adapter,
      policy: loadPreset("medium"),
      newId: () => ids.next(),
      ...(retrieval === "index" ? { retrieval: { pipeline: "index" as const } } : {}),
    },
    {
      store: { name: "files", root, adapter, owner: "dana", scope: DANA },
      adoption: { clock: stillClock, now: () => T_SHARED },
    },
  );
  const app = createApp(workspace, { port: 7313, now: () => NOW });
  const guard = async (body: unknown) => {
    const response = await app.fetch(
      new Request("http://127.0.0.1:7313/api/v1/guard", {
        method: "POST",
        body: JSON.stringify(body),
        headers: { "content-type": "application/json" },
      }),
    );
    return { status: response.status, text: await response.text() };
  };
  return { root, workspace, counter, calls, ids, guard };
}

type Served = Awaited<ReturnType<typeof served>>;

const source = (of: (n: number) => string, from = 0) => {
  let n = from;
  return () => of(n++);
};

async function shared(s: Served, c: Case): Promise<void> {
  s.ids.next = source((n) => uuid(1, n), 1000);
  const { plane } = s.workspace;
  let n = 1;
  for (const x of c.shared) {
    const id = uuid(1, n++);
    if (x.kind === "own") await plane.write(SAM, itemOf(id, SAM.id, SAM.id, x), T_SHARED);
    else if (x.kind === "team")
      await plane.write(person(DANA, ["team:core"]), itemOf(id, "team:core", DANA, x), T_SHARED);
    else {
      const grants = [grantTo(SAM.id, x.kind === "granted-live" ? LIVE : ENDED)];
      await plane.write(person(DANA), itemOf(id, DANA, DANA, { ...x, grants }), T_SHARED);
    }
  }
  if (c.mark) {
    const target = uuid(1, n++);
    await plane.write(
      person(DANA),
      itemOf(target, DANA, DANA, {
        status: "active",
        words: [...c.question],
        grants: [grantTo(SAM.id, LIVE)],
      }),
      T_SHARED,
    );
    expect((await plane.withhold(person(DANA), { item_id: target }, T_SHARED)).decision).toBe(
      "allow",
    );
  }
  // One pass of the background adoption: the store's own memory, in both.
  const adoption = s.workspace.adoption;
  if (adoption === undefined) throw new Error("no background adoption");
  await adoption.tick();
}

async function hidden(s: Served, c: Case): Promise<void> {
  s.ids.next = source((n) => uuid(2, n), 1000);
  const { plane } = s.workspace;
  for (const [j, h] of c.hidden.entries()) {
    const id = uuid(2, j + 1);
    const owner = h.scope === "team:ops" ? person("person:yan", ["team:ops"]) : person(h.scope);
    const w = await plane.write(owner, itemOf(id, h.scope, owner.id, h), T_HIDDEN);
    expect(w.event.decision, `hidden write ${j}`).toBe("allow");
    if (c.mark && h.withheld && h.scope !== "team:ops")
      expect((await plane.withhold(owner, { item_id: id }, T_HIDDEN)).decision).toBe("allow");
  }
  for (let f = 0; f < c.files; f++)
    await writeFile(
      join(s.root, `project_hidden_${f}.md`),
      `---\nname: Hidden ${f}\ndescription: ${c.question.join(" ")} hidden\nmetadata:\n  type: project\n---\n\nThe ${c.question.join(" ")} plan ${f}.\n`,
    );
}

/** The asker's guards on one workspace: each one's status, bytes and work. */
async function asked(s: Served, c: Case) {
  const body = { actor: SAM, question: c.question.join(" "), k: c.k };
  const out: { name: string; status: number; text: string; work: unknown }[] = [];
  const measure = async (name: string) => {
    s.counter.reset();
    const before = { ...s.calls };
    const r = await s.guard(body);
    const after = s.calls;
    out.push({
      name,
      status: r.status,
      text: r.text,
      work: {
        counts: s.counter.counts(),
        store: {
          list: after.list - before.list,
          search: after.search - before.search,
          write: after.write - before.write,
          read: after.read - before.read,
        },
      },
    });
  };
  s.ids.next = source((n) => uuid(3, n), 1000);
  await measure("guard (cold)");
  await measure("guard (warm)");
  // One more hidden write, in both: the asker's snapshot misses in both.
  s.ids.next = source((n) => uuid(4, n), 1000);
  await s.workspace.plane.write(
    person("person:zed"),
    itemOf(uuid(4, 1), "person:zed", "person:zed", { status: "active", words: [...c.question] }),
    T_HIDDEN,
  );
  s.ids.next = source((n) => uuid(3, n), 2000);
  await measure("guard (after a hidden write)");
  return out;
}

forEachBackend((backend: Backend) => {
  describe.each<Retrieval>(["index", "store"])(
    "POST /guard timing parity on the %s (cards GV8, GV67)",
    (retrieval) => {
      test("the route's statements, rows, store calls and response bytes do not depend on hidden items", async () => {
        let returned = 0;
        let runs = 0;
        await fc.assert(
          fc.asyncProperty(arbCase, async (c) => {
            const a = await served(backend, retrieval);
            const b = await served(backend, retrieval);
            await shared(a, c);
            await shared(b, c);
            await hidden(b, c);
            const left = await asked(a, c);
            const right = await asked(b, c);
            for (const [i, l] of left.entries()) {
              const r = right[i];
              if (r === undefined) throw new Error("the workspaces ran different calls");
              expect(l.status, l.name).toBe(200);
              expect(r.status, l.name).toBe(200);
              expect(r.text, `${l.name}: the response's bytes`).toBe(l.text);
              expect(r.work, `${l.name}: the work done`).toEqual(l.work);
              // No adoption, no sweep and no listing on the request path.
              const store = (l.work as { store: { list: number; search: number } }).store;
              expect(store.list).toBe(0);
              // On the text index the store is not asked at all.
              if (retrieval === "index") expect(store.search).toBe(0);
            }
            runs++;
            if ((JSON.parse(left[0]?.text ?? "{}").items ?? []).length > 0) returned++;
          }),
          { numRuns: backend.runs(RUNS), seed: seedFor(`gv8-route-${backend.name}`) },
        );
        expect(runs).toBeGreaterThan(0);
        expect(returned, "runs whose guard returned something").toBeGreaterThan(0);
      }, 600_000);
    },
  );
});
