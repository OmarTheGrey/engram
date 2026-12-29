// Card GV72, ADR 0079: every route of the API, asked with text a database
// cannot take in each field its request holds. Two servers of one history, one
// on SQLite and one on embedded Postgres, are asked the same requests in turn
// (the noninterference kit's, so a route without one fails its coverage), each
// string of each body and path spoilt in turn by half of a surrogate pair,
// U+0000 and U+FFFD, and each content nested too deep. Held for every call:
//
// 1. The two answer alike, status and words, and record the same events: no
//    answer is a database's own error, and none a failure of the server.
// 2. An actor so named is refused, and nothing is recorded.
// 3. The next request, unspoilt, is answered as before, and at the end both
//    logs verify, and hold the projection their events give.
//
// A second part asks random sequences of them, each call spoilt in up to three
// places, seeded; a failure prints its seed and path.

import { allEvents, verifyChain, verifyProjection } from "@engram/core";
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import { type Backend, forEachBackend, sqliteBackend } from "../../core/test/db/backends.ts";
import { seedFor } from "../../core/test/generators.ts";
import { ROUTES } from "../src/routes.ts";
import { signatureCheck } from "../src/signature.ts";
import { type Req, requestCoverage, type Setup, worldsOf } from "./noninterference-kit.ts";

const ODD: Record<string, string> = { lone: "\ud83d", nul: "\u0000", mark: "\ufffd" };
const RUNS = Number(process.env.ENGRAM_HOSTILE_TEXT_RUNS ?? 25);

type Path = (string | number)[];
/** Where each string of a request stands: in its body, or in its path. */
function strings(value: unknown, at: Path = []): Path[] {
  if (typeof value === "string") return [at];
  if (value === null || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([k, v]) =>
    strings(v, [...at, Array.isArray(value) ? Number(k) : k]),
  );
}
/** A path as one field: every place in a list is one. */
const fieldOf = (at: Path) => at.map((k) => (typeof k === "number" ? "[]" : k)).join(".");
const get = (value: unknown, at: Path): unknown =>
  at.reduce<unknown>((v, k) => (v as Record<string | number, unknown>)[k], value);
function put(value: unknown, at: Path, to: unknown): unknown {
  const [k, ...rest] = at;
  if (k === undefined) return to;
  const out = Array.isArray(value) ? [...value] : { ...(value as object) };
  (out as Record<string | number, unknown>)[k] = put(
    (value as Record<string | number, unknown>)[k],
    rest,
    to,
  );
  return out;
}
const nested = (levels: number) => {
  let v: unknown = "amber";
  for (let i = 0; i < levels; i++) v = { a: v };
  return v;
};

type Worlds = Awaited<ReturnType<typeof worldsOf>>;
/** The requests of the plan, but for an erasure's reclaim, which only a SQLite log takes. */
const planOf = (w: Worlds) =>
  w.plan.map(({ route, req }) => {
    if (route.id !== "erase") return { route, req };
    const { reclaim: _reclaim, ...body } = req.body as Record<string, unknown>;
    return { route, req: { ...req, body } as Req };
  });

/** Asks each world the request and holds the two answers and what they recorded alike; the answer. */
async function alike(w: Worlds, route: (typeof ROUTES)[number], req: Req, i: number, what: string) {
  const heads = w.worlds.map((x) => allEvents(x.db).length);
  const answers = [];
  // A failure of the server is thrown by the kit, with the error it logged.
  for (const world of w.worlds) answers.push(await world.call(route, req, i));
  // What a guard took is each server's own time, and a receipt says what it
  // cannot prove of its own kind of database.
  const timed = route.id === "guardStats" || route.id === "erase";
  const [first, ...rest] = answers.map((a) => ({ status: a.status, text: timed ? "" : a.text }));
  for (const other of rest) expect(other, what).toEqual(first);
  // The one route no card has built answers 501.
  if (route.id !== "distill") expect(first?.status, `${what}: ${first?.text}`).toBeLessThan(500);
  expect(first?.text, what).not.toMatch(
    /unsupported Unicode|invalid byte sequence|invalid input syntax|malformed JSON|call stack/,
  );
  const added = w.worlds.map((x, k) =>
    allEvents(x.db)
      .slice(heads[k])
      .map((e) => [e.op, e.decision, e.policy_id, e.reason, e.actor, e.item_id]),
  );
  for (const other of added) expect(other, what).toEqual(added[0]);
  return { status: first?.status, text: first?.text ?? "", added: added[0]?.length ?? 0 };
}

/** What holds of each log at the end, whatever was asked. */
function sound(w: Worlds) {
  for (const { db } of w.worlds) {
    expect(verifyChain(db, { verify: signatureCheck }).first_break).toBeNull();
    expect(verifyProjection(db)).toMatchObject({ verdict: "OK" });
  }
}
const opens = (backend: Backend) =>
  backend.name === "sqlite" ? [backend.open] : [sqliteBackend.open, backend.open];

test("every route has a request to spoil", () => {
  expect(requestCoverage(ROUTES).missing).toEqual([]);
});

forEachBackend((backend) => {
  describe(`every route, asked with text no database takes, on ${backend.name}`, () => {
    // On Postgres each call is some round trips on a log that grows: the
    // waiver, whose handle also keeps each actor's name in a column of its own.
    for (const setup of (backend.name === "postgres"
      ? ["plain", "waiver"]
      : ["plain", "waiver", "shred"]) as Setup[])
      test(`${setup}: each field of each request in turn`, async () => {
        const w = await worldsOf(opens(backend), setup);
        const asked = new Set<string>();
        let i = 0;
        try {
          for (const { route, req } of planOf(w)) {
            const whole = w.ready(req);
            for (const part of ["body", "params"] as const)
              for (const at of strings(whole[part])) {
                const field = `${route.id} ${part}.${fieldOf(at)}`;
                if (asked.has(field)) continue;
                asked.add(field);
                for (const [name, odd] of Object.entries(ODD)) {
                  const spoilt = String(get(whole[part], at)) + odd;
                  // A path carries bytes, and half of a pair has none.
                  const text =
                    part === "params" ? encodeURIComponent(spoilt.toWellFormed()) : spoilt;
                  const what = `${field}, ${name}`;
                  const given = { ...whole, [part]: put(whole[part], at, text) } as Req;
                  const { status, added } = await alike(w, route, given, ++i, what);
                  const [top] = at;
                  if (
                    part === "body" &&
                    top === "actor" &&
                    at[1] !== "level" &&
                    at[1] !== "source"
                  ) {
                    // 403 from a route that takes no self-asserted actor at all.
                    expect([what, status === 400 || status === 403]).toEqual([what, true]);
                    expect(added, what).toBe(0);
                  }
                }
              }
            const item = (whole.body as { item?: { content?: unknown } } | undefined)?.item;
            if (item !== undefined && !asked.has(`${route.id} deep`)) {
              asked.add(`${route.id} deep`);
              // Two levels of the body stand around the content.
              for (const levels of [65, 900, 1000, 3000]) {
                const given = put(whole.body, ["item", "content"], nested(levels));
                const what = `${route.id} item.content, ${levels} levels`;
                const { status, text } = await alike(
                  w,
                  route,
                  { ...whole, body: given },
                  ++i,
                  what,
                );
                if (levels >= 1000)
                  expect([what, status, text]).toEqual([
                    what,
                    400,
                    expect.stringMatching(/nested more than 1000 levels/),
                  ]);
                else
                  expect([what, status, text]).toEqual([
                    what,
                    200,
                    expect.stringMatching(/engram\/write\/text/),
                  ]);
              }
            }
            // The request as it stands is answered, by each world alike.
            const { text, status } = await alike(w, route, whole, ++i, `${route.id}, as it stands`);
            w.note(route.id, { status: status as number, headers: {}, text });
          }
          expect(asked.size).toBeGreaterThan(200);
          sound(w);
        } finally {
          for (const world of w.worlds) world.close();
        }
      }, 600_000);

    test("random sequences, each call spoilt in up to three places", async () => {
      const seed = seedFor("card GV72 hostile text routes");
      const runs = backend.runs(RUNS);
      await fc.assert(
        fc.asyncProperty(
          fc.array(
            fc.tuple(
              fc.nat(),
              fc.array(fc.tuple(fc.nat(), fc.constantFrom(...Object.values(ODD)), fc.boolean()), {
                maxLength: 3,
              }),
            ),
            { minLength: 5, maxLength: 25 },
          ),
          async (calls) => {
            const w = await worldsOf(opens(backend), "plain");
            const plan = planOf(w);
            try {
              for (const [i, [pick, spoils]] of calls.entries()) {
                const { route, req } = plan[pick % plan.length] as (typeof plan)[number];
                let given = w.ready(req);
                const places = strings(given.body);
                for (const [n, odd, before] of places.length === 0 ? [] : spoils) {
                  const at = places[n % places.length] as Path;
                  const text = String(get(given.body, at));
                  given = {
                    ...given,
                    body: put(given.body, at, before ? odd + text : text + odd),
                  } as Req;
                }
                const { text, status } = await alike(w, route, given, i, `${route.id} call ${i}`);
                w.note(route.id, { status: status as number, headers: {}, text });
              }
              sound(w);
            } finally {
              for (const world of w.worlds) world.close();
            }
          },
        ),
        { seed, numRuns: runs, endOnFailure: true },
      );
    }, 600_000);
  });
});
