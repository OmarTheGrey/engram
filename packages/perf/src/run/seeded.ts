// What a world is filled with before it is prepared (card GV59b): card GV2's
// loader and seeds (packages/core/bench/seed-loader.ts,
// research/configs/guard-workload.json). A change here is another world.
//
// The population is card GV2's organisation, 25 scopes of equal size, with
// two of them handed to the world's person so that she reaches some of it:
// the first scope is her team's (team:x) and the second her own
// (person:dana, at most 1,500 items, under the preset's budget of 2,000; the
// rest go to the team). She then reaches 8 per cent of the items and 92 per
// cent are hidden from her. The other events are guards the population asked,
// each with its explanation rows, one asker in the population being her.
//
// Every item is a file of the store as well, which is what a store beside a
// server holds, since each write through it goes to both: 10,000 files at the
// middle size.
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { createFakeAdapter, createFilesAdapter } from "@engram/adapters";
import {
  type Actor,
  type Adapter,
  type Db,
  loadPreset,
  type MemoryItem,
  migrate,
} from "@engram/core";
import { seedItems, seedReads } from "../../../core/bench/seed-loader.ts";
import {
  GUARD_SEED_EVENT_RANGE,
  guardAskers,
  guardHistory,
  guardPopulation,
  guardWorkloadOf,
  itemId,
  orgScope,
  topicWord,
} from "../../../core/bench/workload.ts";
import { keepLogChain, keepLogDigestKey } from "../../../server/src/workspace.ts";
import { DANA, REPO } from "../world.ts";

export const WORKLOAD = join(REPO, "research/configs/guard-workload.json");
export const workload = () => guardWorkloadOf(JSON.parse(readFileSync(WORKLOAD, "utf8")));

/** Her own notes at most: preset medium keeps 2,000 of a person's, and the world adds some. */
const OWN = 1500;

/** Card GV2's population with the first scope the team's and the second hers. */
function population(size: number) {
  const w = workload();
  let own = 0;
  return guardPopulation(w, size).map(({ actor, item }) => {
    if (item.scope === orgScope(1) && own < OWN) {
      own++;
      const provenance = { ...item.provenance, actor: DANA.id };
      return { actor: DANA, item: { ...item, scope: DANA.id, owner: DANA.id, provenance } };
    }
    if (item.scope !== orgScope(0) && item.scope !== orgScope(1)) return { actor, item };
    return { actor: { ...actor, memberships: ["team:x"] }, item: { ...item, scope: "team:x" } };
  }) as { actor: Actor; item: MemoryItem }[];
}

/** The guards asked before: card GV2's history, asked by the same population with her in it. */
function history(count: number) {
  const w = workload();
  const askers = guardAskers(w).map((a, i) =>
    i === 1
      ? DANA
      : {
          ...a,
          memberships: a.memberships
            .filter((m) => m !== orgScope(1))
            .map((m) => (m === orgScope(0) ? "team:x" : m)),
        },
  );
  return guardHistory(w, count).map((a) => ({
    actor: askers[a.asker] as Actor,
    question: topicWord(w, a.topic),
    k: w.questions.k,
  }));
}

/**
 * The files adapter's own writes, a few hundred to a folder, moved together
 * after: each write lists its folder and takes its lock, which over one
 * growing folder is hours for the largest size. The files are byte for byte
 * the adapter's.
 */
function folderWriter(into: string, scratch: string): { adapter: Adapter; done(): void } {
  const EACH = 250;
  let n = 0;
  let at: Adapter | undefined;
  const folder = (i: number) => join(scratch, `f${i}`);
  return {
    adapter: {
      name: "files",
      write: (item: MemoryItem) => {
        if (n % EACH === 0 || at === undefined)
          at = createFilesAdapter({ root: folder(Math.floor(n / EACH)), owner: "dana" });
        n++;
        return at.write(item);
      },
    } as Adapter,
    done: () => {
      for (let i = 0; i * EACH < n; i++)
        for (const f of readdirSync(folder(i)).filter((x) => x.endsWith(".md")))
          renameSync(join(folder(i), f), join(into, f));
      rmSync(scratch, { recursive: true, force: true });
    },
  };
}

/** Fills an empty log and an empty store with a size's items and events. */
export async function seed(
  open: () => Db,
  mem: string,
  size: { items: number; events: number },
  say: (s: string) => void = () => undefined,
): Promise<void> {
  const w = workload();
  const policy = loadPreset("medium");
  let ids = 0;
  const newId = () => itemId(GUARD_SEED_EVENT_RANGE, ++ids);
  const db = open();
  mkdirSync(mem, { recursive: true });
  const files = folderWriter(mem, `${mem}-seeding`);
  try {
    migrate(db);
    keepLogChain(db);
    keepLogDigestKey(db);
    const progress = (what: string) => (n: number) => {
      if (n % 10_000 === 0) say(`${n} ${what}`);
    };
    const at = { at: w.at, newId };
    await seedItems({ db, adapter: files.adapter, policy }, population(size.items), {
      ...at,
      progress: progress(`of ${size.items} items`),
    });
    files.done();
    // The history's guards match over the projection, as a store without a search has it.
    const adapter = createFakeAdapter({ search: false });
    await seedReads({ db, adapter, policy }, history(size.events - size.items), {
      ...at,
      progress: progress(`of ${size.events - size.items} reads`),
    });
  } finally {
    db.close();
  }
}
