// Card GV21's third review (B2): a connection lost just after a commit. The
// act stands in the log and only its answer is lost, so no route may answer
// that it failed or was not committed; each answers as it would have, or with
// 503 naming the events the asker's own acts had recorded, and those alone. Every route of the table is
// asked, by the requests of the noninterference kit (its own test refuses a
// route without any), so a new route, or a new read after an old route's
// commit, is held to the same rule without a line here. Two losses: after the
// call's first commit, which cuts an act of several steps in the middle, and
// after its last, which loses the answer alone. The database stays away until
// the call has ended.
import { createFakeAdapter } from "@engram/adapters";
import {
  allEvents,
  type Db,
  DbConnectionLostError,
  loadPreset,
  logUnavailableWords,
  migrate,
  openSqlite,
  type Policy,
} from "@engram/core";
import { createEngramClient } from "@engram/sdk";
import { describe, expect, test } from "vitest";
import { createApp } from "../src/app.ts";
import { CHANGES_NOTHING, ROUTES } from "../src/routes.ts";
import { workspaceOf } from "../src/workspace.ts";
import { BASE, id, itemFor, NOW, PORT } from "./helpers.ts";
import { askerOf, foreignId, requestCoverage, runRoutes } from "./noninterference-kit.ts";

const ADDRESS = "10.0.0.5:5432";
const gone = () =>
  new DbConnectionLostError(`postgres: could not reach Postgres again: connect ${ADDRESS}`);

/** A log whose database goes away once `after` transactions of a call have recorded an event. */
function losing() {
  const real = openSqlite(":memory:");
  let after = Number.POSITIVE_INFINITY;
  let landings = 0;
  let away = false;
  let depth = 0;
  const alive = () => {
    if (away) throw gone();
  };
  const ids = () =>
    real
      .prepare("SELECT id FROM events ORDER BY seq")
      .all()
      .map((r) => String(r.id));
  const events = () =>
    real
      .prepare("SELECT body FROM events ORDER BY seq")
      .all()
      .map((r) => JSON.parse(String(r.body)) as Event);
  const count = () => Number(real.prepare("SELECT count(*) AS n FROM events").get()?.n ?? 0);
  const ready = () =>
    real.prepare("SELECT 1 AS n FROM sqlite_master WHERE name = 'events'").get() !== undefined;
  const db: Db = {
    ...real,
    exec: (sql) => {
      alive();
      real.exec(sql);
    },
    prepare(sql) {
      alive();
      const s = real.prepare(sql);
      return {
        run: (...p) => {
          alive();
          return s.run(...p);
        },
        get: (...p) => {
          alive();
          return s.get(...p);
        },
        all: (...p) => {
          alive();
          return s.all(...p);
        },
      };
    },
    transaction: (fn, options) => {
      alive();
      const before = depth === 0 && ready() ? count() : 0;
      depth++;
      try {
        const out = real.transaction(fn, options);
        if (depth === 1 && ready() && count() > before) {
          landings++;
          if (landings >= after) away = true;
        }
        return out;
      } finally {
        depth--;
      }
    },
  };
  return {
    db,
    ids,
    events,
    /** Runs one call; the database goes away after its `n`th recording commit, and is back when it ends. */
    async during<T>(
      n: number,
      call: () => Promise<T>,
    ): Promise<{ out: T; landings: number; lost: boolean }> {
      after = n;
      landings = 0;
      try {
        const out = await call();
        return { out, landings, lost: away };
      } finally {
        away = false;
        after = Number.POSITIVE_INFINITY;
      }
    },
  };
}

type Mode = "first" | "last";

interface Event {
  id: string;
  op: string;
  actor: string;
  decision: string;
  reason: string;
}

const ASKER = askerOf("person").id;
/** Whether the asker made `e` itself: an adoption is the server's act for the store, its owner asking or not, and what a sweep retires may be hidden. */
const own = (e: Event) =>
  (e.actor === ASKER || e.actor === `import:${ASKER}`) &&
  !e.reason.startsWith("adopted from store ") &&
  !(["retire", "evict"].includes(e.op) && e.decision === "allow");

/** Every call of every route with the loss: what each answered against what the log holds, and what the asker may be told of it. */
async function run(mode: Mode, noninterference = false, foreign = false) {
  // How many commits of each call record something, in a world that loses nothing.
  const steps: number[] = [];
  const whole = losing();
  await runRoutes(
    () => whole.db,
    noninterference,
    () => false,
    async (_route, i, call) => {
      steps[i] = (await whole.during(Number.POSITIVE_INFINITY, call)).landings;
    },
    foreign,
  );
  const log = losing();
  const wrong: string[] = [];
  const lostOn = new Set<string>();
  const unavailable = new Set<string>();
  let hidden = 0;
  await runRoutes(
    () => log.db,
    noninterference,
    (e) => e instanceof DbConnectionLostError,
    async (route, i, call) => {
      const before = log.ids().length;
      const { out, lost } = await log.during(
        mode === "first" ? 1 : Math.max(1, steps[i] ?? 1),
        call,
      );
      if (!lost) return;
      lostOn.add(route.id);
      const all = log.events().slice(before);
      const landed = all.filter(own).map((e) => e.id);
      const others = all.filter((e) => !own(e));
      hidden += others.length;
      const say = (what: string) =>
        void wrong.push(`${route.id} (call ${i}): ${what}: ${out.text.slice(0, 400)}`);
      if (out.text.includes(ADDRESS)) say("names the database's address");
      if (out.status === 200) {
        // An act of several steps may report a step as lost; never one that landed.
        if (/was not committed/.test(out.text) && mode === "last")
          say("says a landed act was not committed");
        return;
      }
      if (out.status !== 503) return say(`answered ${out.status}`);
      unavailable.add(route.id);
      const { error } = JSON.parse(out.text) as {
        error: { code: string; message: string; recorded?: string[] };
      };
      if (error.code !== "log_unavailable") say(`code ${error.code}`);
      if (/step in progress was not committed/.test(error.message))
        say("speaks of an act that did not land");
      // Nothing of what another's act did beside the asker's: neither that act nor its item.
      const secrets = [...others.map((e) => e.id), ...(foreign ? [foreignId(i)] : [])];
      if (secrets.some((id) => out.text.includes(id))) say("names what the asker is not told");
      if (CHANGES_NOTHING.has(route.id)) {
        if (error.message !== ASK_AGAIN || error.recorded !== undefined)
          say("does not simply say to ask again");
      } else if (landed.length === 0) {
        // The very words of a call that recorded nothing at all.
        if (error.message !== NOTHING_NAMED || error.recorded !== undefined)
          say("tells that something was recorded that is not the asker's");
      } else if (noninterference) {
        if (error.recorded !== undefined || landed.some((id) => out.text.includes(id)))
          say("tells the ids or the number of its events under noninterference");
        if (!/its act, which stands/.test(error.message)) say("does not say that its act stands");
      } else {
        if (!/stands/.test(error.message)) say("does not say that what it recorded stands");
        if (JSON.stringify(error.recorded) !== JSON.stringify(landed))
          say(`names ${JSON.stringify(error.recorded)}, the asker made ${JSON.stringify(landed)}`);
      }
    },
    foreign,
  );
  return { wrong, lostOn, unavailable, hidden };
}

const lostWords = (changesNothing: boolean) =>
  logUnavailableWords(new DbConnectionLostError("postgres: x"), { changesNothing });
const ASK_AGAIN = lostWords(true);
const NOTHING_NAMED = lostWords(false);

/**
 * The routes on the content or the authority side whose requests here record
 * no event, so there is no commit of theirs to lose anything after: the
 * listings, plans and checks, which append none, and three acts the kit's
 * requests do not carry out, each held elsewhere. One that comes to record an
 * event fails the test until it is taken off.
 */
const RECORDS_NOTHING: readonly string[] = [
  // Listings, plans and checks.
  ...["approvals", "auditExport", "conflicts", "consent", "eventAttestations", "events", "explain"],
  ...[
    "explainAbsent",
    "findings",
    "lineage",
    "notices",
    "policyHistory",
    "procedures",
    "scopeDiff",
  ],
  ...["sources", "twinAnswerEvidence", "twinAsks", "twinDelivered", "twinDisclosures", "twinHeld"],
  ...["twinHoldMarks", "whoCanRead", "whoCanReadItem", "withholds"],
  ...["actsPlan", "checkProcedure", "checkWrite", "twinConfirmCheck"],
  // Its acts are Plane.promote and Plane.refuse, one by one: packages/core/test/unit/plane/after-commit.test.ts.
  "approvalsBatch",
  // The kit's log has no finding open for its asker to resolve: each action has a run of its own below.
  "resolveFinding",
  // It records an event only on a voice an agent changed; one transaction, read inside it.
  "twinVoiceSeen",
];

describe("a connection lost just after a commit never makes an act that stands a failure", () => {
  test("every route has requests in the table, and one added without any is refused", () => {
    expect(requestCoverage(ROUTES)).toEqual({ missing: [], stale: [] });
    expect(requestCoverage([...ROUTES, { id: "newRoute" }]).missing).toEqual(["newRoute"]);
    // An acting route whose requests record nothing must be listed as such, with where it is held.
    expect(RECORDS_NOTHING.filter((id) => !ROUTES.some((r) => r.id === id))).toEqual([]);
  });

  test.each(["first", "last"] as const)(
    "lost after the call's %s commit, on every route",
    async (mode) => {
      const { wrong, lostOn } = await run(mode);
      expect(wrong).toEqual([]);
      // Every route that acts was cut, or says above why it could not be.
      const acting = ROUTES.filter((r) => r.acts !== "none").map((r) => r.id);
      expect(acting.filter((id) => !lostOn.has(id) && !RECORDS_NOTHING.includes(id))).toEqual([]);
      expect(RECORDS_NOTHING.filter((id) => lostOn.has(id))).toEqual([]);
    },
    120_000,
  );

  test("a write, a promotion and a grant answer as they would have: nothing of theirs is read after the commit", async () => {
    const { unavailable } = await run("last");
    for (const id of ["write", "promote", "approve", "changeGrants"])
      expect(unavailable).not.toContain(id);
  }, 120_000);

  // The fourth review: before a read the server adopts its store's memories as
  // the store's owner, and the asker's 503 named that act.
  test.each([
    ["first", false],
    ["last", false],
    ["first", true],
    ["last", true],
  ] as const)(
    "a store that is another person's, with a new memory before every call, lost after the %s commit (noninterference %s): the asker is told of its own acts alone, in the same words as if there had been none",
    async (mode, noninterference) => {
      const { wrong, hidden } = await run(mode, noninterference, true);
      expect(wrong).toEqual([]);
      // The world had something to hide, or this proved nothing.
      expect(hidden).toBeGreaterThan(20);
    },
    120_000,
  );

  test("under responses.noninterference neither the ids nor the number of a call's events is told", async () => {
    expect((await run("first", true)).wrong).toEqual([]);
  }, 120_000);
});

// Card GV54, item 21: the store adopted before a read is the server's act,
// though it is recorded as its owner's and the owner is the one asking.
describe("a call lost just after the server adopted its caller's own store", () => {
  const person = {
    ...{ id: "person:dana", level: "person" as const, memberships: ["person:dana"] },
    source: "user" as const,
  };
  /** The same person acting in a role, whose timeline holds nothing of the person scope. */
  const role = { ...person, level: "role" as const, memberships: ["role:lead"] };
  const ACTS = [
    ["a supersession", "/api/v1/supersede", { item_id: id(501), accept: [id(502)] }],
    ["a confirmation", "/api/v1/twin/confirm", { item_id: id(501) }],
    ["an answer", "/api/v1/twin/interview/answer", { question: "role", answer: "I lead it." }],
  ] as const;

  test.each(
    [person, role].flatMap((who) => ACTS.map((act) => [who.level, act[0], who, act] as const)),
  )(
    "as a %s, %s: answered in the words of a call that recorded nothing",
    async (_l, _n, who, act) => {
      const log = losing();
      migrate(log.db);
      const adapter = createFakeAdapter();
      let n = 0;
      const workspace = workspaceOf(
        {
          ...{ db: log.db, adapter, policy: loadPreset("medium") },
          newId: () => `01980000-0000-7000-8000-${String(++n).padStart(12, "0")}`,
        },
        { store: { name: "fake", root: "", adapter, owner: "dana", scope: "person:dana" } },
      );
      await adapter.write(itemFor(1) as never);
      const app = createApp(workspace, { port: PORT, now: () => NOW });
      const [, path, body] = act;
      const call = async () => {
        const res = await app.request(`${BASE}${path}`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ actor: who, ...body }),
        });
        return { status: res.status, text: await res.text() };
      };
      const { out, lost } = await log.during(1, call);
      expect(lost).toBe(true);
      const [adopted, ...rest] = log.events();
      expect([adopted?.reason.startsWith("adopted from store "), rest]).toEqual([true, []]);
      expect(out.status, out.text).toBe(503);
      expect(out.text).not.toContain(adopted?.id as string);
      const { error } = JSON.parse(out.text) as { error: { message: string; recorded?: string[] } };
      expect(error.recorded).toBeUndefined();
      expect(error.message).toBe(NOTHING_NAMED);
    },
  );
});

// Card E8.7's resolve, which a person makes from the console: it writes the
// item's next version, then reads the log again for the answer it is shown.
describe("a finding resolved whose connection is lost just after the commit", () => {
  const MEMBERS = ["person:dana", "team:x"];
  const dana = {
    id: "person:dana",
    level: "person" as const,
    memberships: MEMBERS,
    source: "user" as const,
  };
  const linting: Policy = {
    ...loadPreset("medium"),
    lints: { enabled: ["duplicate"], thresholds: {} },
  };

  test.each([
    ["retire", { kind: "retire" }, (i: Stored) => i.status === "retired"],
    [
      "edit-scope",
      { kind: "edit-scope", scope: "person:dana" },
      (i: Stored) => i.scope === "person:dana",
    ],
    [
      "add-provenance",
      { kind: "add-provenance", ref: "doc/handbook#freeze" },
      (i: Stored) => i.provenance.ref === "doc/handbook#freeze",
    ],
  ] as const)(
    "%s: told as done or as standing, and never done twice",
    async (_kind, action, done) => {
      const log = losing();
      migrate(log.db);
      let n = 0;
      const workspace = workspaceOf({
        db: log.db,
        adapter: createFakeAdapter(),
        policy: linting,
        newId: () => `01980000-0000-7000-8000-${String(++n).padStart(12, "0")}`,
      });
      const app = createApp(workspace, { port: PORT, now: () => NOW });
      const client = createEngramClient({ baseUrl: BASE, fetch: async (r) => app.fetch(r) });
      for (const k of [1, 2])
        await client.POST("/api/v1/items", {
          body: { actor: dana, item: itemFor(k, { scope: "team:x", content: "the same fact" }) },
        });
      await client.POST("/api/v1/lint", { body: { actor: dana, scope: "team:x" } });
      const findings = async () =>
        (await client.POST("/api/v1/findings", { body: { actor: dana } })).data?.findings ?? [];
      const [finding] = await findings();
      expect(finding?.item_id).toBe(id(502));
      const resolve = () =>
        client.POST("/api/v1/findings/resolve", {
          body: { actor: dana, finding_id: finding?.id as string, action },
        });

      const before = log.ids().length;
      const { out, lost } = await log.during(1, resolve);
      expect(lost).toBe(true);
      const landed = log.ids().slice(before);
      expect(landed).toHaveLength(1);
      const said = JSON.stringify(out.data ?? out.error);
      expect(said).not.toContain(ADDRESS);
      if (out.response.status !== 200) {
        expect(out.response.status).toBe(503);
        expect(out.error?.error).toMatchObject({ code: "log_unavailable", recorded: landed });
        expect(out.error?.error.message).toMatch(/stands.*Do not make the call again/);
      }
      // It is done: the item is as the action left it, and the finding is no longer open.
      const item = allEvents(log.db).at(-1)?.item as Stored | undefined;
      expect(item !== undefined && done(item)).toBe(true);
      expect(await findings()).toEqual([]);
      // Made again all the same, it finds nothing to resolve and records nothing.
      expect((await resolve()).response.status).toBe(404);
      expect(log.ids()).toHaveLength(before + 1);
    },
  );
});

type Stored = { status: string; scope: string; provenance: { ref: string } };
