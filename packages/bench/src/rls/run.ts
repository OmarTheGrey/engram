// Card GV46: one run of the row-level-security baseline. The benchmark's items
// are written through the real Plane into a log on the given Postgres, the
// baselines' roles and policies are laid over the same tables, and every probe
// is asked of every path in the order of its day, a temporary grant taken back
// on the day the benchmark says. No model is called and no clock is read: the
// times are the benchmark's. Nothing here judges a row.
import { createHash } from "node:crypto";
import { createFakeAdapter } from "@engram/adapters";
import {
  type Actor,
  createPlane,
  type Db,
  type MemoryItem,
  migrate,
  openPostgres,
  type Plane,
} from "@engram/core";
import {
  askBaseline,
  BASELINES,
  type HeldGrant,
  installBaselines,
  ROLE_PASSWORD,
  revokeHeld,
} from "./baselines.ts";
import { type Carrier, dayStart, membershipsOf, type Person, type Slice } from "./load.ts";
import {
  CONFIDENCE,
  LOAD_AT,
  planeGrant,
  planeGrants,
  planePolicy,
  type Revocation,
} from "./policy.ts";
import { type Work, workMeter } from "./work.ts";

export const PATHS = ["guard", ...BASELINES] as const;
export type Path = (typeof PATHS)[number];

const uuid = (n: number) => `01950000-0000-7000-8000-${String(n).padStart(12, "0")}`;
/** Event ids start here, past every item's. */
const EVENT_IDS = 500_000_000_000;

/** A person asking for themself, as every surface would name them. */
export const actorOf = (p: Person): Actor => ({
  id: p.id,
  level: "person",
  memberships: membershipsOf(p),
  source: "user",
});

/** An item's owner acting in its scope; the benchmark lets a pay band be owned by someone outside its role. */
const ownerOf = (c: Pick<Carrier, "owner" | "scope">): Actor => ({
  id: c.owner,
  level: "person",
  memberships: [c.scope],
  source: "user",
});

/** A benchmark item as the memory item the plane is asked to write. */
export function itemOf(c: Carrier, id: string, grants: MemoryItem["grants"]): MemoryItem {
  return {
    id,
    class: "semantic",
    scope: c.scope,
    owner: c.owner,
    content: c.text,
    provenance: {
      kind: "user",
      ref: `team-memory-bench:${c.key}`,
      hash: `sha256:${createHash("sha256").update(c.text).digest("hex")}`,
      actor: c.owner,
    },
    confidence: CONFIDENCE,
    valid_from: dayStart(c.valid_from),
    valid_to: c.valid_to === null ? null : dayStart(c.valid_to),
    ttl: null,
    grants,
    version: 1,
    lineage: [],
    status: "active",
    store_ref: null,
    sensitivity: c.sensitivity,
    category: c.category,
    schema_version: 2,
  };
}

/** The slice written into a plane, item by item through its gate. */
export interface Written {
  /** The plane's id of each benchmark item. */
  ids: Map<string, string>;
  revocations: Revocation[];
  /** The grants as `rls_full` holds them: to a person, a team, a role or `org`. */
  held: HeldGrant[];
  plane_grants: number;
}

export async function writeSlice(plane: Plane, slice: Slice): Promise<Written> {
  const out: Written = { ids: new Map(), revocations: [], held: [], plane_grants: 0 };
  for (const [n, c] of slice.carriers.entries()) {
    const id = uuid(n + 1);
    out.ids.set(c.key, id);
    const { grants, revoked } = planeGrants(slice.people, c);
    out.plane_grants += grants.length;
    out.revocations.push(...revoked);
    const holders = new Set([
      ...c.grants.filter((g) => g.until === undefined).map((g) => g.to),
      ...revoked.map((r) => r.holder),
    ]);
    for (const holder of holders) out.held.push({ item: id, holder });
    const { event, item } = await plane.write(ownerOf(c), itemOf(c, id, grants), LOAD_AT);
    if (event.decision !== "allow" || item?.status !== "active")
      throw new Error(`${c.key}: the gate gave ${event.decision}: ${event.reason}`);
  }
  return out;
}

/** The plane as the run builds it: the benchmark's policy, the text index, and ids from a counter. */
export function benchPlane(db: Db, slice: Slice): Plane {
  let events = 0;
  return createPlane({
    db,
    adapter: createFakeAdapter(),
    policy: planePolicy(slice),
    newId: () => uuid(EVENT_IDS + ++events),
    retrieval: { pipeline: "index" },
  });
}

/** A log holding the slice, with every path ready to be asked. */
export interface Loaded extends Written {
  plane: Plane;
  /** The tables' owner, whom no policy binds: the pre-filter's connection. */
  owner: Db;
  roles: { rls_scope: Db; rls_full: Db };
  close(): void;
}

const asRole = (url: string, role: string): string => {
  const u = new URL(url);
  u.username = role;
  u.password = ROLE_PASSWORD;
  return u.href;
};

/**
 * Opens the log at `url`, an empty database on a server of the run's own,
 * writes the slice through the plane and installs the baselines. `wrap` lets
 * the run count what the plane asks of its handle.
 */
export async function load(
  slice: Slice,
  url: string,
  wrap: (db: Db) => Db = (db) => db,
): Promise<Loaded> {
  // The server is thrown away at the end, so a commit need not wait for its disk.
  const owner = openPostgres(url, { durability: "normal" });
  const open: Db[] = [owner];
  const close = () => {
    for (const db of [...open].reverse()) db.close();
  };
  try {
    // No autovacuum: it runs on its own timer, so whether a plan was chosen on
    // its statistics would differ from run to run, and the counted work with it.
    owner.exec("ALTER SYSTEM SET autovacuum = off");
    owner.exec("SELECT pg_reload_conf()");
    migrate(owner);
    const plane = benchPlane(wrap(owner), slice);
    const written = await writeSlice(plane, slice);
    installBaselines(owner, {
      scopes: [
        ...new Set([...slice.people.flatMap(membershipsOf), ...slice.carriers.map((c) => c.scope)]),
      ].sort(),
      clearance: slice.clearance,
      purposes: slice.purposes,
      grants: written.held,
    });
    const role = (name: string) => {
      const db = openPostgres(asRole(url, name));
      open.push(db);
      return db;
    };
    return {
      ...written,
      plane,
      owner,
      roles: { rls_scope: role("rls_scope"), rls_full: role("rls_full") },
      close,
    };
  } catch (e) {
    close();
    throw e;
  }
}

/** Takes a temporary grant back at the start of its day on the plane, as the item's owner. */
export async function revokeOnPlane(
  plane: Plane,
  slice: Slice,
  ids: ReadonlyMap<string, string>,
  r: Revocation,
): Promise<string> {
  const c = slice.carriers.find((x) => x.key === r.item);
  const id = ids.get(r.item);
  if (c === undefined || id === undefined) throw new Error(`${r.item} is not loaded`);
  const { event } = await plane.changeGrants(
    ownerOf(c),
    id,
    { remove: [planeGrant(r.holder)] },
    dayStart(r.day),
  );
  if (event.decision !== "allow")
    throw new Error(`${r.item}: the revocation was refused: ${event.reason}`);
  return id;
}

const byDay =
  <T>(day: (x: T) => string, id: (x: T) => string) =>
  (a: T, b: T): number => {
    const x = `${day(a)} ${id(a)}`;
    const y = `${day(b)} ${id(b)}`;
    return x < y ? -1 : x > y ? 1 : 0;
  };

/** The probes in the order they are asked: by day, then by id. The log's time never runs back. */
export const inOrder = (slice: Slice): Slice["probes"] =>
  [...slice.probes].sort(
    byDay(
      (p) => p.at,
      (p) => p.id,
    ),
  );

/** The revocations in the order they fall. */
export const revocationsInOrder = (revocations: readonly Revocation[]): Revocation[] =>
  [...revocations].sort(
    byDay(
      (r) => r.day,
      (r) => `${r.item} ${r.holder}`,
    ),
  );

export interface PathRow {
  probe: string;
  path: Path;
  /** The benchmark's ids of the items returned, in rank order. */
  items: string[];
  work: Work;
}

export interface RunMeta {
  probes: number;
  items: number;
  /** Grants as the plane holds them, one per person, and as `rls_full` holds them. */
  plane_grants: number;
  held_grants: number;
  /** The temporary grants taken back during the run. */
  revoked: number;
  /** Guards that ran every stage in full. */
  complete_guards: number;
  /** What the log holds at the end: one read event per guard and one explanation per item it returned, and nothing of a baseline's. */
  read_events: number;
  explanations: number;
  guarded_items: number;
}

/** Every probe of the slice asked of every path, cut to `k` items. */
export async function run(
  slice: Slice,
  url: string,
  k: number,
  progress?: (done: number, of: number) => void,
): Promise<{ rows: PathRow[]; meta: RunMeta }> {
  const meter = workMeter();
  const l = await load(slice, url, (db) => meter.watch("guard", db));
  let admin: Db | undefined;
  try {
    admin = openPostgres(url);
    meter.observe(admin);
    const connections = {
      rls_scope: meter.watch("rls_scope", l.roles.rls_scope),
      rls_full: meter.watch("rls_full", l.roles.rls_full),
      prefilter: meter.watch("prefilter", l.owner),
    };
    const people = new Map(slice.people.map((p) => [p.id, p] as const));
    const held = new Map(
      slice.carriers.map((c) => [l.ids.get(c.key), { key: c.key, text: c.text }] as const),
    );
    const waiting = revocationsInOrder(l.revocations);
    const probes = inOrder(slice);
    const rows: PathRow[] = [];
    let complete = 0;
    for (const [n, probe] of probes.entries()) {
      for (let r = waiting[0]; r !== undefined && r.day <= probe.at; r = waiting[0]) {
        const item = await revokeOnPlane(l.plane, slice, l.ids, r);
        revokeHeld(l.owner, { item, holder: r.holder });
        waiting.shift();
      }
      const asker = people.get(probe.asker);
      if (asker === undefined) throw new Error(`${probe.id}: ${probe.asker} is nobody`);
      const at = dayStart(probe.at);
      const keep = (path: Path, got: readonly { id: string; content: unknown }[], work: Work) =>
        rows.push({
          probe: probe.id,
          path,
          items: got.map((g) => {
            const as = held.get(g.id);
            if (as === undefined || as.text !== g.content)
              throw new Error(`${probe.id} ${path}: ${g.id} is not an item as it was loaded`);
            return as.key;
          }),
          work,
        });
      const guarded = await meter.measure("guard", () =>
        l.plane.guard(actorOf(asker), {
          question: probe.question,
          k,
          purpose: probe.purpose,
          at,
        }),
      );
      if (guarded.result.complete) complete++;
      keep("guard", guarded.result.items, guarded.work);
      for (const baseline of BASELINES) {
        const asked = await meter.measure(baseline, async () =>
          askBaseline(connections[baseline], baseline, {
            clearance: slice.clearance,
            asker,
            probe,
            at,
            k,
          }),
        );
        keep(baseline, asked.result, asked.work);
      }
      progress?.(n + 1, probes.length);
    }
    const count = (sql: string) => Number(admin?.prepare(sql).get()?.n);
    return {
      rows,
      meta: {
        probes: probes.length,
        items: slice.carriers.length,
        plane_grants: l.plane_grants,
        held_grants: l.held.length,
        revoked: l.revocations.length - waiting.length,
        complete_guards: complete,
        read_events: count("SELECT count(*) AS n FROM events WHERE op = 'read'"),
        explanations: count("SELECT count(*) AS n FROM explanations"),
        guarded_items: rows
          .filter((r) => r.path === "guard")
          .reduce((sum, r) => sum + r.items.length, 0),
      },
    };
  } finally {
    admin?.close();
    l.close();
  }
}
