// Card GV59d1: text the plane accepts and a database's JSON reader refuses
// (src/db/stored-json.ts) puts no guard and no read out of service. One item
// holding a lone surrogate or U+0000 made every guard that met it throw on
// Postgres, for good, and one nested deeper than a thousand levels on SQLite:
// the statements of the guard on the text index took a path of the stored
// body. Held here, on each backend, in the clear and sealed:
//
// 1. A log of items that hold each such text, in a content string, a record's
//    key, its facet, its value, a reference and a nesting, some withheld by
//    their facet, answers every guard and every read, for a member of the
//    owner's scope, a grantee and the owner, asked by a question that holds
//    the text too. Every guard answers as the one before the card does, which
//    judged each item in JavaScript, byte for byte.
// 2. Every answer, the events and the refusals of an id that is none are the
//    same on Postgres as on SQLite.
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import { migrate } from "../../../src/db/migrate.ts";
import { type Actor, createPlane, type GuardQuery, type PlaneDeps } from "../../../src/plane.ts";
import type { MemoryItem } from "../../../src/schema.ts";
import { type Backend, forEachBackend, sqliteBackend } from "../../db/backends.ts";
import { fakeKeyProvider } from "../../fakes/key-provider.ts";
import { guard as guardBefore } from "../../helpers/guard-before/guard.ts";
import { AT, id, item, testPolicy } from "./helpers.ts";

const nested = (() => {
  let v: unknown = "x";
  for (let i = 0; i < 1200; i++) v = { a: v };
  return v;
})();
/** Each text a reader refuses, as a value, and one that only looks like it. */
const TEXTS: [string, string][] = [
  ["a lone high surrogate", "amber \ud83d"],
  ["a lone low surrogate", "amber \ude00 tail"],
  ["U+0000", "amber a\u0000b"],
  ["a backslash, a u and digits", "amber \\ud83d \\\\u0000"],
];

const person = (name: string, more: string[] = []): Actor => ({
  id: `person:${name}`,
  level: "person",
  memberships: [`person:${name}`, ...more],
  source: "user",
});
const DANA = person("dana", ["team:x"]);
const READERS: [string, Actor][] = [
  ["a member", person("sam", ["team:x", DANA.id])],
  ["a grantee", person("gil")],
  ["the owner", DANA],
];

/** The contents that hold `v` in each place one may, and one nested too deep. */
const contents = (v: string): MemoryItem["content"][] =>
  [
    v,
    { [`k ${v}`]: "amber" },
    { facet: v, key: "k", value: "amber" },
    { facet: "projects", key: v, value: `amber ${v}` },
    { facet: `projects${v}`, key: "k", value: "amber" },
    { facet: "tone", key: "k", value: v, more: { facet: "projects" } },
    { note: "amber", facet: "projects", confidence: 0.1, lineage: [v], v: nested },
    { note: "amber", v: nested },
    "amber plain",
  ] as MemoryItem["content"][];

async function world(backend: Backend, v: string, shred: boolean, withheld = true) {
  const db = backend.open();
  migrate(db);
  let n = 0;
  const deps: PlaneDeps = {
    db,
    adapter: createFakeAdapter({ search: false }),
    policy: testPolicy(shred ? { erasure: { mode: "shred" } } : {}),
    newId: () => id(900_000 + ++n),
    retrieval: { pipeline: "index" },
    ...(shred ? { keyProvider: fakeKeyProvider({ seed: "hostile-text" }) } : {}),
  };
  const plane = createPlane(deps);
  let i = 0;
  for (const scope of ["team:x", DANA.id])
    for (const content of contents(v)) {
      const { event } = await plane.write(
        DANA,
        item(++i, {
          owner: DANA.id,
          scope,
          content,
          confidence: 0.5 + i / 100,
          lineage: i > 1 ? [id(i - 1)] : [],
          provenance: {
            kind: "user",
            ref: v,
            hash: `sha256:${"0".repeat(64)}`,
            actor: DANA.id,
          },
          grants: [
            {
              to: "person:gil",
              class: "semantic",
              mode: "read",
              expires: "2027-06-01T00:00:00Z",
            },
          ],
        } as Partial<MemoryItem>),
        AT,
      );
      expect(event.decision, event.reason).toBe("allow");
    }
  if (withheld)
    expect((await plane.withhold(DANA, { facet: "projects" }, AT)).decision).toBe("allow");
  return { deps, plane, items: i };
}

/** An answer or the refusal it is, without what the clock says. */
async function said(call: () => unknown): Promise<unknown> {
  try {
    const r = await call();
    return JSON.parse(
      JSON.stringify(r, (key, value) => (key === "timings" ? undefined : value)) ?? "null",
    );
  } catch (e) {
    return `${(e as Error).name}: ${(e as Error).message}`;
  }
}

/** Every guard and every read of `who` on the log, in turn. */
async function answers(w: Awaited<ReturnType<typeof world>>, who: Actor, v: string) {
  const { plane, deps, items } = w;
  const out: [string, unknown][] = [];
  const ask = async (what: string, call: () => unknown) => {
    out.push([what, await said(call)]);
  };
  const other = READERS[1]?.[1] as Actor;
  const guards: [string, GuardQuery][] = [
    ["guard", { question: "amber", k: 30, at: AT }],
    ["guard, asked with it", { question: `amber ${v}`, k: 30, at: AT }],
    ["guard, cut", { question: "amber", k: 2, at: AT }],
    ["guard, no word", { question: "?", at: AT }],
    [
      "guard over candidates",
      { question: "amber", at: AT, candidates: Array.from({ length: items }, (_, n) => id(n + 1)) },
    ],
    [
      "guard for an audience",
      {
        question: "amber",
        at: AT,
        k: 30,
        audience: [{ ...other, memberships: [...other.memberships] }],
      },
    ],
  ];
  for (const [what, query] of guards) {
    const before = await guardBefore(deps, who, query);
    const now = await plane.guard(who, query);
    const shown = (g: typeof now) => [
      g.items,
      g.explanations,
      g.filtered,
      g.complete,
      g.event?.reason,
    ];
    expect(shown(now), what).toEqual(shown(before));
    out.push([what, shown(now)]);
    await ask(`${what}, explained`, () => plane.explain(who, now.event?.id as string));
  }
  await ask("candidate that is no id", () =>
    plane.guard(who, { question: "amber", at: AT, candidates: [id(1), `z${v}`] }),
  );
  await ask("view as", () =>
    plane.viewAs(who, { actor: other, question: `amber ${v}`, at: AT } as never),
  );
  await ask("read", () => plane.read(who, { text: `amber ${v}`, at: AT }));
  await ask("read all", () => plane.read(who, { at: AT }));
  for (let n = 1; n <= items; n++)
    await ask(`read ${n}`, () => plane.readById(who, id(n), { at: AT }));
  await ask("read no id", () => plane.readById(who, `z${v}`, { at: AT }));
  await ask("absent", () => plane.explainAbsent(who, id(4), { text: v, at: AT } as never));
  await ask("absent, no id", () => plane.explainAbsent(who, `z${v}`, { at: AT } as never));
  await ask("who can read", () => plane.whoCanReadItem(who, id(1), AT));
  await ask("scopes", () => plane.listScopes(who, AT));
  await ask("export", () => plane.export(who, AT));
  return out;
}

forEachBackend((backend) => {
  describe(`text a JSON reader refuses, on ${backend.name}`, () => {
    for (const [name, v] of TEXTS)
      for (const shred of [false, true])
        test(`${name}${shred ? ", sealed" : ""}: every guard and read answers, as JavaScript judges and as SQLite does`, async () => {
          const here = await world(backend, v, shred);
          const there =
            backend.name === "sqlite" ? undefined : await world(sqliteBackend, v, shred);
          for (const [who, actor] of READERS) {
            const got = await answers(here, actor, v);
            const items = got.find(([what]) => what === "guard")?.[1] as [unknown[]];
            expect(items[0].length, who).toBeGreaterThan(0);
            // What a facet keeps is kept, whatever else its item holds.
            if (actor !== DANA) expect(JSON.stringify(got)).not.toContain(JSON.stringify(id(13)));
            if (there !== undefined) expect(got, who).toEqual(await answers(there, actor, v));
          }
          // Words that carry it into an event's reason, or name an event.
          const asked = async (w: typeof here) => [
            await said(() => w.plane.askPerson(READERS[0]?.[1] as Actor, DANA.id, v, AT)),
            await said(() => w.plane.refuse(DANA, id(1), v as never, AT as never)),
            w.plane.events().map((e) => [e.op, e.decision, e.reason]),
          ];
          const mine = await asked(here);
          if (there !== undefined) expect(mine).toEqual(await asked(there));
        }, 120_000);

    // An actor's id is text of any kind too, and a grant may name it.
    test("an asker whose own id holds a lone surrogate is answered as the guard before answers it", async () => {
      const { deps, plane } = await world(backend, "amber", false, false);
      const odd = person("odd\ud83d");
      const grants = [
        { to: odd.id, class: "semantic", mode: "read", expires: "2027-06-01T00:00:00Z" },
      ];
      const over = { owner: DANA.id, scope: "team:x", content: "amber for the odd", grants };
      await plane.write(DANA, item(50, over as Partial<MemoryItem>), AT);
      const query = { question: "amber", k: 5, at: AT };
      const before = await guardBefore(deps, odd, query);
      const now = await plane.guard(odd, query);
      expect(now.items.map((i) => i.id)).toEqual([id(50)]);
      expect([now.items, now.explanations, now.filtered, now.event?.reason]).toEqual([
        before.items,
        before.explanations,
        before.filtered,
        before.event?.reason,
      ]);
    });
  });
});
