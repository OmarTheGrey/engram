// Card GV5: the plane's text index (plane/text-index.ts, migration 16). On a
// plane built with `retrieval: { pipeline: "index" }` a guard's candidates
// are exactly the items the asker reaches holding a word of its question
// under the stated tokeniser, stopwords dropped (the oracle here is a
// reference tokeniser of this file, not matchesQuery), each with its matched
// words in its explanation; SQLite and embedded Postgres return the same
// candidates over a seeded corpus with punctuation, case and non-ASCII text;
// an instrumented Db shows the postings a guard reads are the same with and
// without items in scopes the asker does not reach; without the option, and
// for Plane.read with it, every answer is as before; an index rebuilt from
// the events, or filled by the migration, equals the incremental one; an
// offboarding leaves no row and no word of the erased content in the index
// or its shadow tables; under erasure.mode shred a person scope's content is
// never indexed in plaintext, nor named in an explanation row (its words are
// given as places in the question); an item withheld from the asker inside a
// reached partition is filtered after the fetch, which is refilled past it;
// the fetch offers active items first and the guard's reason states its cut;
// and compatibility characters fold to lower case after decomposition, so
// both backends hold the same words (review of card GV5).
import { readFileSync, writeFileSync } from "node:fs";
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import { type Db, forwardSnapshot, type Param, type Statement } from "../../../src/db/db.ts";
import { MIGRATIONS, migrate } from "../../../src/db/migrate.ts";
import { openSqlite } from "../../../src/db/sqlite.ts";
import { rebuild } from "../../../src/events.ts";
import { reachWork } from "../../../src/items.ts";
import { offboard } from "../../../src/plane/offboard.ts";
import { readCounts, readGuard } from "../../../src/plane/read-reason.ts";
import {
  catchUpTextIndex,
  clearTextIndex,
  FILL_BYTES,
  fetchIndexed,
  fillTextIndex,
  MAX_TERM_LENGTH,
  partitionOf,
  postingOf,
  scopePartOf,
  TEXT_INDEX_STOPWORDS,
  termComponents,
  termsNamed,
  textIndexState,
  wordTerms,
} from "../../../src/plane/text-index.ts";
import {
  type Actor,
  createPlane,
  InvalidCallError,
  type Plane,
  type PlaneDeps,
} from "../../../src/plane.ts";
import { parsePolicy } from "../../../src/policy/load.ts";
import { findResidue, scanBytes } from "../../../src/residue.ts";
import type { MemoryItem, Policy } from "../../../src/schema.ts";
import { type Backend, forEachBackend } from "../../db/backends.ts";
import { fakeKeyProvider } from "../../fakes/key-provider.ts";
import { AT, id, item, testPolicy } from "./helpers.ts";

const TWIN = parsePolicy(
  readFileSync(new URL("../../../../pi-package/profiles/twin.yaml", import.meta.url), "utf8"),
  "twin.yaml",
);

// ------------------------------------------------------------- the oracle

const STOP = new Set(TEXT_INDEX_STOPWORDS);

/**
 * The reference tokeniser: a code point at a time, decomposed and then
 * lower-cased (a compatibility character decomposes to capitals), combining
 * marks skipped, a word ended by any code point that is not a letter or a
 * number. Written apart from wordTerms on purpose.
 */
function refWords(text: string): string[] {
  const out: string[] = [];
  let word = "";
  const end = () => {
    if (word !== "" && word.length <= MAX_TERM_LENGTH && !STOP.has(word) && !out.includes(word))
      out.push(word);
    word = "";
  };
  for (const ch of text.normalize("NFKD").toLowerCase().normalize("NFKD")) {
    if (/^\p{M}$/u.test(ch)) continue;
    if (/^[\p{L}\p{N}]$/u.test(ch)) word += ch;
    else end();
  }
  end();
  return out;
}

const textOf = (c: unknown) => (typeof c === "string" ? c : JSON.stringify(c));

describe("the stated tokeniser", () => {
  test("words are lower-cased, stripped of marks, split on what is not a letter or a number, stopwords dropped", () => {
    expect(wordTerms("The Café's NAÏVE über-cool plan, for 2027?")).toEqual([
      "cafe",
      "naive",
      "uber",
      "cool",
      "plan",
      "2027",
    ]);
    expect(wordTerms("東京 and Zürich; ﬁnal")).toEqual(["東京", "zurich", "final"]);
    expect(wordTerms("the and of what")).toEqual([]);
    expect(wordTerms(`${"a".repeat(MAX_TERM_LENGTH + 1)} ok`)).toEqual(["ok"]);
    expect(wordTerms("release release RELEASE")).toEqual(["release"]);
    // Review of card GV5: compatibility characters decompose to capitals,
    // which are folded after the decomposition (mathematical bold, a unit
    // sign, fullwidth letters).
    expect(wordTerms("𝐇𝐞𝐥𝐥𝐨 ㎁ ＷＯＲＬＤ")).toEqual(["hello", "na", "world"]);
    for (const w of wordTerms("𝐇𝐞𝐥𝐥𝐨 ㎁ Ⅻ ℌ ＷＯＲＬＤ Ǆ ﬀ")) expect(w).toBe(w.toLowerCase());
  });

  test("agrees with the reference tokeniser on a seeded corpus", () => {
    const rng = seeded(7);
    for (let i = 0; i < 500; i++) {
      const text = sentence(rng, 2 + Math.floor(rng() * 10));
      expect(wordTerms(text), text).toEqual(refWords(text));
    }
  });

  test("a sealed item's components name places, which the asker's own question reads back as words", () => {
    const q = refWords("When does the Release freeze start?");
    expect(termComponents(["freeze", "release"], q)).toEqual({
      "term:freeze": 1 / 3,
      "term:release": 1 / 3,
    });
    expect(termComponents(["freeze", "release"], q, true)).toEqual({
      "term#2": 1 / 3,
      "term#1": 1 / 3,
    });
    expect(
      termsNamed(
        { "term#2": 0.5, "term:rota": 0.5, "term#9": 0.1, recency: 1 },
        "When does the Release freeze start?",
      ),
    ).toEqual(["freeze", "rota"]);
  });

  test("a posting names its partition (the hex of the scope, class, stated level and category, joined by y), then x, then the word", () => {
    expect(scopePartOf("team:core")).toBe("7465616d3a636f7265");
    const plain = partitionOf({ scope: "team:core", class: "semantic" });
    expect(plain).toBe("7465616d3a636f7265y73656d616e746963yy");
    expect(postingOf(plain, "release")).toBe("7465616d3a636f7265y73656d616e746963yyxrelease");
    // Card GV10: a labelled item's partition names its level and category.
    expect(
      partitionOf({
        scope: "team:core",
        class: "semantic",
        sensitivity: "private",
        category: "pay",
      }),
    ).toBe("7465616d3a636f7265y73656d616e746963y70726976617465y706179");
    expect(plain).not.toMatch(/x/);
  });

  test("node:sqlite has FTS5 with contentless deletes and secure-delete", () => {
    const db = openSqlite(":memory:");
    try {
      db.exec(
        "CREATE VIRTUAL TABLE f USING fts5(terms, content='', contentless_delete=1, tokenize='ascii', detail='none')",
      );
      db.exec("INSERT INTO f (f, rank) VALUES ('secure-delete', 1)");
      db.prepare("INSERT INTO f (rowid, terms) VALUES (?, ?)").run(1, "axcafé axzürich");
      expect(db.prepare("SELECT rowid FROM f WHERE f MATCH ?").all('"axcafé"')).toHaveLength(1);
      db.prepare("DELETE FROM f WHERE rowid = ?").run(1);
      expect(db.prepare("SELECT rowid FROM f WHERE f MATCH ?").all('"axcafé"')).toHaveLength(0);
    } finally {
      db.close();
    }
  });
});

// ------------------------------------------------------------- the corpus

/** A seeded generator (mulberry32). */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const VOCAB = [
  "Release",
  "release",
  "freeze",
  "FREEZE",
  "café",
  "Cafe",
  "naïve",
  "Zürich",
  "zurich",
  "東京",
  "Ελλάδα",
  "über",
  "budget's",
  "2027",
  "Q3",
  "the",
  "and",
  "of",
  "on-call",
  "rota",
  "ﬁnal",
  "deploy",
  "rollback",
  "incident",
  "𝐇𝐞𝐥𝐥𝐨",
  "hello",
  "㎁",
];
const SEPS = [" ", ", ", "-", "? ", "!\n", " / ", "...", "\t", "'"];

function sentence(rng: () => number, n: number): string {
  let s = "";
  for (let i = 0; i < n; i++) {
    s += VOCAB[Math.floor(rng() * VOCAB.length)];
    if (i < n - 1) s += SEPS[Math.floor(rng() * SEPS.length)];
  }
  return s;
}

const READER: Actor = {
  id: "person:r",
  level: "person",
  memberships: ["person:r", "team:a"],
  source: "user",
};
const WRITER: Actor = {
  id: "person:w",
  level: "person",
  memberships: ["person:w", "team:a", "team:b", "team:c"],
  source: "user",
};
const GRANT = {
  to: READER.id,
  class: "semantic" as const,
  mode: "read" as const,
  expires: "2027-06-01T00:00:00Z",
};

/**
 * The seeded corpus: items in team:a (the reader's), team:b (out of reach,
 * every fifth granted to the reader) and the reader's own person scope,
 * some with structured content; `hidden` more in team:c, never reached.
 */
function corpus(seed: number, hidden: number): { by: Actor; item: MemoryItem }[] {
  const rng = seeded(seed);
  const out: { by: Actor; item: MemoryItem }[] = [];
  let n = 1;
  const add = (by: Actor, scope: string, over: Partial<MemoryItem> = {}) => {
    const words = sentence(rng, 2 + Math.floor(rng() * 6));
    out.push({
      by,
      item: item(n++, {
        scope,
        owner: by.id,
        content: rng() < 0.15 ? { note: words, tags: ["x"] } : words,
        confidence: 0.6 + Math.floor(rng() * 4) / 10,
        valid_from: `2026-10-${String(1 + Math.floor(rng() * 20)).padStart(2, "0")}T00:00:00Z`,
        ...over,
      } as Partial<MemoryItem>),
    });
  };
  for (let i = 0; i < 30; i++) add(WRITER, "team:a");
  for (let i = 0; i < 20; i++) add(WRITER, "team:b", i % 5 === 0 ? { grants: [GRANT] } : {});
  for (let i = 0; i < 10; i++) add(READER, "person:r");
  for (let i = 0; i < hidden; i++) add(WRITER, "team:c");
  return out;
}

interface Env {
  db: Db;
  deps: PlaneDeps;
  plane: Plane;
}

function envOn(
  db: Db,
  options: { index?: boolean; fetch?: number; policy?: Policy; deps?: Partial<PlaneDeps> } = {},
): Env {
  migrate(db);
  let n = 0;
  const deps: PlaneDeps = {
    db,
    adapter: createFakeAdapter(),
    policy: options.policy ?? testPolicy(),
    newId: () => id(900_000 + ++n),
    ...(options.index === true
      ? {
          retrieval: {
            pipeline: "index" as const,
            ...(options.fetch === undefined ? {} : { fetch: options.fetch }),
          },
        }
      : {}),
    ...options.deps,
  };
  return { db, deps, plane: createPlane(deps) };
}

async function seed(env: Env, items: { by: Actor; item: MemoryItem }[]): Promise<void> {
  for (const { by, item: it } of items) {
    const { event } = await env.plane.write(by, it, AT);
    expect(event.decision, `${it.id}: ${event.reason}`).toBe("allow");
  }
}

const QUESTIONS = [
  "When is the release freeze?",
  "café in Zürich",
  "Q3 budget",
  "東京 deploy rollback",
  "who is on-call this rota",
  "naive ELLADA final",
  "Ελλάδα",
  "hello na",
];

/** What the oracle says a guard of `question` by the reader is offered: ids, each with its matched words. */
function expected(items: readonly MemoryItem[], question: string): Map<string, string[]> {
  const q = refWords(question);
  const out = new Map<string, string[]>();
  for (const it of items) {
    const reached =
      READER.memberships.includes(it.scope) || it.grants.some((g) => g.to === READER.id);
    if (!reached) continue;
    const held = new Set(refWords(textOf(it.content)));
    const matched = q.filter((w) => held.has(w));
    if (matched.length > 0) out.set(it.id, matched);
  }
  return out;
}

/** The matched words a guard's explanation names, by item. */
const matchedOf = (e: { item_id: string; score: { components: Record<string, number> } }) =>
  Object.keys(e.score.components)
    .filter((k) => k.startsWith("term:"))
    .map((k) => k.slice("term:".length));

/** The positions (from 1) of the question's words a sealed item's explanation names (`term#<n>`). */
const positionsOf = (e: { score: { components: Record<string, number> } }) =>
  Object.keys(e.score.components)
    .filter((k) => k.startsWith("term#"))
    .map((k) => Number(k.slice("term#".length)));

/** Every table of the log (the index's shadow tables among them) holding `needle`, in text or bytes. */
function tablesHolding(db: Db, needle: string): string[] {
  const names = (
    db.dialect === "sqlite"
      ? db
          .prepare(
            "SELECT name FROM sqlite_master WHERE type = 'table' AND sql NOT LIKE 'CREATE VIRTUAL%' ORDER BY name",
          )
          .all()
      : db
          .prepare(
            "SELECT tablename AS name FROM pg_tables WHERE schemaname = current_schema() ORDER BY tablename",
          )
          .all()
  ).map((r) => String(r.name));
  const bytes = Buffer.from(needle, "utf8");
  return names.filter((t) =>
    db
      .prepare(`SELECT * FROM ${t}`)
      .all()
      .some((row) =>
        Object.values(row).some((v) =>
          v instanceof Uint8Array ? Buffer.from(v).includes(bytes) : String(v).includes(needle),
        ),
      ),
  );
}

/** A Db that records every statement touching the text index, with its parameters and rows. */
function recording(db: Db): { db: Db; seen: { sql: string; params: Param[]; rows: unknown }[] } {
  const seen: { sql: string; params: Param[]; rows: unknown }[] = [];
  const wrap = (sql: string, s: Statement): Statement => ({
    run: (...p) => s.run(...p),
    get: (...p) => {
      const r = s.get(...p);
      if (/item_text/.test(sql)) seen.push({ sql, params: p, rows: r });
      return r;
    },
    all: (...p) => {
      const r = s.all(...p);
      if (/item_text/.test(sql)) seen.push({ sql, params: p, rows: r });
      return r;
    },
  });
  return {
    db: {
      dialect: db.dialect,
      exec: (sql) => db.exec(sql),
      transaction: (fn) => db.transaction(fn),
      close: () => db.close(),
      prepare: (sql) => wrap(sql, db.prepare(sql)),
    },
    seen,
  };
}

/** The index as stored: each row by item id, and the postings (FTS5's vocabulary, or the tsvector's lexemes). */
function snapshot(db: Db): { rows: unknown[]; postings: string[] } {
  const rows = db
    .prepare("SELECT item_id, scope, sealed FROM item_text_rows ORDER BY item_id")
    .all()
    .map((r) => ({ item_id: r.item_id, scope: r.scope, sealed: Number(r.sealed) }));
  let postings: string[];
  if (db.dialect === "sqlite") {
    db.exec(
      "CREATE VIRTUAL TABLE IF NOT EXISTS temp.item_text_vocab USING fts5vocab(main, item_text, 'row')",
    );
    postings = db
      .prepare("SELECT term, doc FROM temp.item_text_vocab ORDER BY term")
      .all()
      .map((r) => `${String(r.term)}:${Number(r.doc)}`);
  } else {
    postings = db
      .prepare("SELECT posting, count(*) AS doc FROM item_text GROUP BY posting ORDER BY posting")
      .all()
      .map((r) => `${String(r.posting)}:${Number(r.doc)}`);
  }
  return { rows, postings };
}

/** The bytes of every table of the index, as one string, for a word left in a page. */
function indexBytes(db: Db): Uint8Array {
  const tables =
    db.dialect === "sqlite"
      ? [
          "item_text_rows",
          "item_text_data",
          "item_text_idx",
          "item_text_docsize",
          "item_text_config",
        ]
      : ["item_text_rows", "item_text"];
  const parts: Buffer[] = [];
  for (const t of tables)
    for (const row of db.prepare(`SELECT * FROM ${t}`).all())
      for (const v of Object.values(row))
        parts.push(v instanceof Uint8Array ? Buffer.from(v) : Buffer.from(String(v), "utf8"));
  return new Uint8Array(Buffer.concat(parts));
}

forEachBackend((backend: Backend) => {
  describe(`card GV5 on ${backend.name}`, () => {
    test("a guard's candidates are exactly the reached items holding a word of the question, each explained word by word", async () => {
      const items = corpus(11, 15);
      const env = envOn(backend.migrated(), { index: true });
      await seed(env, items);
      for (const question of QUESTIONS) {
        const want = expected(
          items.map((x) => x.item),
          question,
        );
        const got = await env.plane.guard(READER, { question, k: 100, at: AT });
        expect(readCounts(got.event)?.candidates, question).toBe(want.size);
        expect(new Set(got.items.map((i) => i.id)), question).toEqual(new Set(want.keys()));
        for (const e of got.explanations) {
          // Every offered item is explained by a word (review of card GV5).
          expect(matchedOf(e).length, `${question}: ${e.item_id}`).toBeGreaterThan(0);
          expect(matchedOf(e), `${question}: ${e.item_id}`).toEqual(want.get(e.item_id));
          const parts = Object.values(e.score.components).reduce((a, b) => a + b, 0);
          expect(e.score.total).toBeCloseTo(parts, 12);
          for (const w of matchedOf(e))
            expect(e.score.components[`term:${w}`]).toBeCloseTo(1 / refWords(question).length, 12);
        }
      }
    });

    test("both backends offer the same candidates in the same order: the golden of the seeded corpus", async () => {
      const items = corpus(23, 5);
      const env = envOn(backend.migrated(), { index: true });
      await seed(env, items);
      const answers: Record<string, string[]> = {};
      for (const question of QUESTIONS)
        answers[question] = (await env.plane.guard(READER, { question, k: 100, at: AT })).items.map(
          (i) => i.id,
        );
      // One fixture beside the test, which both backends must give:
      // ENGRAM_UPDATE_GOLDEN=1 writes it from SQLite's answers.
      const golden = new URL("./text-index.golden.json", import.meta.url);
      if (process.env.ENGRAM_UPDATE_GOLDEN === "1" && backend.name === "sqlite")
        writeFileSync(golden, `${JSON.stringify(answers, null, 2)}\n`);
      expect(JSON.parse(readFileSync(golden, "utf8"))).toEqual(answers);
      expect(Object.values(answers).every((ids) => ids.length > 0)).toBe(true);
    });

    test("the postings a guard reads are the same with and without items in scopes the asker does not reach", async () => {
      const runs: { seen: unknown[]; postings: string[] }[] = [];
      for (const hidden of [0, 200]) {
        const raw = backend.migrated();
        const rec = recording(raw);
        const env = envOn(rec.db, { index: true });
        await seed(env, corpus(31, hidden));
        rec.seen.length = 0;
        for (const question of QUESTIONS)
          await env.plane.guard(READER, { question, k: 100, at: AT });
        // Every posting the guards asked for, and how many items each lists.
        const asked = new Set<string>();
        for (const s of rec.seen)
          if (/MATCH|posting = q\.value/.test(s.sql))
            // The postings are the statement's one JSON list (card GV7 put the
            // liveness times before it on SQLite).
            for (const q of JSON.parse(
              String(s.params.find((p) => String(p).startsWith("[")) ?? "[]"),
            ) as string[])
              asked.add(q.replace(/^"|"$/g, ""));
        for (const p of asked) expect(p.startsWith(`${scopePartOf("team:c")}y`), p).toBe(false);
        const counts = [...asked].sort().map((p) => {
          const n =
            raw.dialect === "sqlite"
              ? raw
                  .prepare("SELECT count(*) AS n FROM item_text WHERE item_text MATCH ?")
                  .get(`"${p}"`)
              : raw.prepare("SELECT count(*) AS n FROM item_text WHERE posting = ?").get(p);
          return `${p}:${Number(n?.n)}`;
        });
        runs.push({
          seen: rec.seen.map((s) => ({ ...s, sql: s.sql.replace(/\s+/g, " ") })),
          postings: counts,
        });
        // The hidden items are indexed: the postings exist, in a partition never asked.
        const all = fetchIndexed(
          raw,
          [partitionOf({ scope: "team:c", class: "semantic" })],
          ["release", "freeze"],
          10_000,
          { at: AT, validAt: AT },
        );
        expect(all.length > 0).toBe(hidden > 0);
      }
      expect(runs[1]?.postings).toEqual(runs[0]?.postings);
      expect(runs[1]?.seen).toEqual(runs[0]?.seen);
    });

    test("without the option guards and reads are as before, and with it Plane.read is too", async () => {
      const items = corpus(41, 10);
      const plain = envOn(backend.migrated());
      const indexed = envOn(backend.migrated(), { index: true });
      await seed(plain, items);
      await seed(indexed, items);
      for (const question of QUESTIONS) {
        const a = await plain.plane.read(READER, { text: question, at: AT });
        const b = await indexed.plane.read(READER, { text: question, at: AT });
        expect(b).toEqual(a);
      }
      for (const question of QUESTIONS) {
        // A guard without the option is the plain read's first k (card GV1).
        const g = await plain.plane.guard(READER, { question, k: 3, at: AT });
        const r = await plain.plane.read(READER, { text: question, at: AT });
        expect(g.items).toEqual(r.items.slice(0, 3));
        expect(g.explanations.every((e) => matchedOf(e).length === 0)).toBe(true);
      }
    });

    test("an index rebuilt from the events, or filled by the migration, equals the incremental one", async () => {
      const env = envOn(backend.migrated(), { index: true });
      await seed(env, corpus(53, 20));
      // Some changes: a new version with other words, a move by promotion's
      // write, a retirement (no word changes).
      const first = (await env.plane.read(WRITER, { at: AT })).items[0] as MemoryItem;
      await env.plane.write(
        WRITER,
        { ...first, version: first.version + 1, content: "rewritten rollback notes" } as MemoryItem,
        AT,
      );
      const incremental = snapshot(env.db);
      expect(textIndexState(env.db)).toMatchObject({ exists: true, agrees: true, missing: 0 });
      rebuild(env.db);
      expect(snapshot(env.db)).toEqual(incremental);
      // The migration's fill: the tables dropped and migration 16 run again.
      env.db.transaction(() => {
        env.db.exec("DROP TABLE item_text");
        env.db.exec("DROP TABLE item_text_rows");
        env.db.prepare("DELETE FROM schema_migrations WHERE id = ?").run(16);
      });
      expect(textIndexState(env.db)).toMatchObject({ exists: false, agrees: false });
      expect(migrate(env.db, MIGRATIONS)).toEqual([16]);
      expect(snapshot(env.db)).toEqual(incremental);
    });

    test("card GV67: an index behind the log is made again whole, once, equal to the incremental one; one that is not is left alone", async () => {
      const env = envOn(backend.migrated(), { index: true });
      expect(catchUpTextIndex(env.db)).toBe(false);
      await seed(env, corpus(67, 12));
      const incremental = snapshot(env.db);
      expect(catchUpTextIndex(env.db)).toBe(false);
      for (const end of ["min", "max"]) {
        const row = env.db.prepare(`SELECT ${end}(id) AS id FROM items`).get();
        // Its row gone, its words left behind.
        env.db.prepare("DELETE FROM item_text_rows WHERE item_id = ?").run(String(row?.id));
        expect(catchUpTextIndex(env.db), end).toBe(true);
        expect(snapshot(env.db), end).toEqual(incremental);
        expect(catchUpTextIndex(env.db), end).toBe(false);
      }
    });

    test("card GV67's review: a fill of very wordy items, small ones between them, equals the incremental index, no statement past the fill's bytes but an item's own", async () => {
      const inner = backend.migrated();
      const env = envOn(inner, { index: true });
      const words = (from: number, n: number) =>
        Array.from({ length: n }, (_, i) => `w${(from + i).toString(36)}`).join(" ");
      // One posting is about 40 bytes: 40,000 words are 1.6 MB, so two fit a
      // statement and three do not; 120,000 are over the limit alone.
      const sizes = [3, 40_000, 5, 40_000, 40_000, 2, 120_000, 4, 40_000];
      await seed(
        env,
        sizes.map((n, k) => ({
          by: WRITER,
          item: item(k + 1, { scope: "team:a", content: words(k * 7, n) }),
        })),
      );
      const incremental = snapshot(inner);
      const sent: { sql: string; bytes: number }[] = [];
      let unsettled = 0;
      let cleared = 0;
      const db: Db = {
        dialect: inner.dialect,
        exec: (sql) => {
          if (/^DELETE FROM item_text /.test(sql)) cleared++;
          inner.exec(sql);
        },
        transaction: (fn) => inner.transaction(fn),
        ...forwardSnapshot(inner),
        close: () => inner.close(),
        prepare: (sql) => {
          const s = inner.prepare(sql);
          return {
            run: (...p) => {
              const bytes = p.reduce<number>((n, x) => n + Buffer.byteLength(String(x)), 0);
              if (/INSERT INTO item_text \(/.test(sql)) {
                sent.push({ sql, bytes });
                expect(++unsettled, "one batch an exchange").toBe(1);
              }
              return s.run(...p);
            },
            // What needs an answer sends every write held before it.
            get: (...p) => {
              unsettled = 0;
              return s.get(...p);
            },
            all: (...p) => {
              unsettled = 0;
              return s.all(...p);
            },
          };
        },
      };
      clearTextIndex(db);
      expect(snapshot(inner)).toEqual({ rows: [], postings: [] });
      // On Postgres in parts, none of which can pass a statement's time.
      if (backend.name === "postgres") expect(cleared).toBeGreaterThan(1);
      fillTextIndex(db);
      expect(snapshot(inner)).toEqual(incremental);
      if (backend.name === "postgres") {
        // Two pairs of wordy items with the small ones, and the oversized one by itself.
        expect(sent).toHaveLength(3);
        // An id beside each item's postings is all a batch adds.
        expect(sent.filter((x) => x.bytes > FILL_BYTES + 100 * sizes.length)).toHaveLength(1);
      }
    }, 120_000);

    test("an offboarding leaves no row and no word of the erased content in the index or its shadow tables", async () => {
      const env = envOn(backend.migrated(), { index: true, policy: TWIN });
      const dana: Actor = {
        id: "person:dana",
        level: "person",
        memberships: ["person:dana"],
        source: "user",
      };
      const canary = "zanzibarquokka";
      for (const [n, content] of [
        [1, `the ${canary} release plan`],
        [2, `${canary} and the freeze`],
      ] as const) {
        const { event } = await env.plane.write(
          dana,
          item(n, { scope: dana.id, owner: dana.id, content }),
          AT,
        );
        expect(event.decision, event.reason).toBe("allow");
      }
      expect(snapshot(env.db).postings.some((p) => p.includes(canary))).toBe(true);
      const report = await offboard(
        env.deps,
        dana,
        { person: dana.id, roles: [] },
        "2026-10-26T12:00:00Z",
      );
      expect(report.decision, report.reason).toBe("allow");
      expect(snapshot(env.db)).toEqual({ rows: [], postings: [] });
      expect(scanBytes(indexBytes(env.db), [{ key: "canary", text: canary }])).toEqual([]);
      const scan = await findResidue(
        { db: env.db, adapter: env.deps.adapter },
        { person: dana.id, needles: [{ key: "canary", text: canary }] },
      );
      expect(scan.hits.filter((h) => h.table.startsWith("item_text"))).toEqual([]);
    });

    test("under erasure.mode shred a person scope's content is never indexed in plaintext, and its owner's guard still finds it", async () => {
      const provider = fakeKeyProvider({ seed: "gv5" });
      const shred: Policy = testPolicy({ id: "test+shred", erasure: { mode: "shred" } });
      const env = envOn(backend.migrated(), {
        index: true,
        policy: shred,
        deps: { keyProvider: provider },
      });
      const dana: Actor = {
        id: "person:dana",
        level: "person",
        memberships: ["person:dana", "team:a"],
        source: "user",
      };
      const canary = "quokkazanzibar";
      // A word of the sealed item alone (review of card GV5): no table of the
      // log may hold it in plaintext, before a guard or after one.
      const secret = "wombatkalahari";
      const { event } = await env.plane.write(
        dana,
        item(1, { scope: dana.id, owner: dana.id, content: `my ${canary} ${secret} notes` }),
        AT,
      );
      expect(event.decision, event.reason).toBe("allow");
      const team = await env.plane.write(
        dana,
        item(2, { scope: "team:a", owner: dana.id, content: `team ${canary} notes` }),
        AT,
      );
      expect(team.event.decision, team.event.reason).toBe("allow");
      const snap = snapshot(env.db);
      expect(snap.rows).toContainEqual({ item_id: id(1), scope: dana.id, sealed: 1 });
      expect(snap.rows).toContainEqual({ item_id: id(2), scope: "team:a", sealed: 0 });
      expect(snap.postings.filter((p) => p.includes(canary))).toHaveLength(1);
      expect(snap.postings.some((p) => p.includes(scopePartOf(dana.id)))).toBe(false);
      expect(tablesHolding(env.db, secret)).toEqual([]);
      const mine = await env.plane.guard(dana, {
        question: `${canary} ${secret}`,
        k: 10,
        at: AT,
      });
      expect(mine.items.map((i) => i.id)).toEqual([id(1), id(2)]);
      const [sealed, inTeam] = mine.explanations as [
        (typeof mine.explanations)[number],
        (typeof mine.explanations)[number],
      ];
      // The item in the clear names its word; the sealed one only the
      // positions of the question's words it holds, never a word, in the
      // answer and in the explanation row the log keeps.
      expect(matchedOf(inTeam)).toEqual([canary]);
      expect(matchedOf(sealed)).toEqual([]);
      expect(positionsOf(sealed)).toEqual([1, 2]);
      expect(sealed.score.components["term#1"]).toBeCloseTo(1 / 2, 12);
      expect(tablesHolding(env.db, secret)).toEqual([]);
      // Nor does a plain read, nor a grantee's guard over the sealed item.
      await env.plane.read(dana, { text: secret, at: AT });
      const sam: Actor = {
        id: "person:sam",
        level: "person",
        memberships: ["person:sam"],
        source: "user",
      };
      const granted = await env.plane.changeGrants(
        dana,
        id(1),
        { add: [{ ...GRANT, to: sam.id }] },
        AT,
      );
      expect(granted.event.decision, granted.event.reason).toBe("allow");
      const theirs = await env.plane.guard(sam, { question: secret, k: 10, at: AT });
      expect(theirs.items.map((i) => i.id)).toEqual([id(1)]);
      expect(positionsOf(theirs.explanations[0] as (typeof theirs.explanations)[number])).toEqual([
        1,
      ]);
      expect(tablesHolding(env.db, secret)).toEqual([]);
    });

    test("an item withheld from the asker in a reached partition is filtered after the fetch, which is refilled past it", async () => {
      const dana: Actor = {
        id: "person:dana",
        level: "person",
        memberships: ["person:dana"],
        source: "user",
      };
      const sam: Actor = {
        id: "person:sam",
        level: "person",
        memberships: ["person:sam", "person:dana"],
        source: "user",
      };
      const env = envOn(backend.migrated(), { index: true, fetch: 2, policy: TWIN });
      const contents = [
        [1, "budget plan budget review"],
        [2, "budget plan"],
        [3, "budget notes"],
        [4, "lunch"],
      ] as const;
      for (const [n, content] of contents) {
        const { event } = await env.plane.write(
          dana,
          item(n, { scope: dana.id, owner: dana.id, content }),
          AT,
        );
        expect(event.decision, event.reason).toBe("allow");
      }
      const before = await env.plane.guard(sam, { question: "budget plan review", k: 10, at: AT });
      expect(before.items.map((i) => i.id)).toEqual([id(1), id(2)]);
      const held = await env.plane.withhold(dana, { item_id: id(1) }, AT);
      expect(held.decision, held.event.reason).toBe("allow");
      const after = await env.plane.guard(sam, { question: "budget plan review", k: 10, at: AT });
      expect(after.items.map((i) => i.id)).toEqual([id(2), id(3)]);
      // Dana, who withheld it, still meets her item.
      const own = await env.plane.guard(dana, { question: "budget plan review", k: 10, at: AT });
      expect(own.items.map((i) => i.id)).toEqual([id(1), id(2)]);
    });

    test("the fetch offers active items first, then most words, then the latest valid_from, and the guard's reason states its cut", async () => {
      const env = envOn(backend.migrated(), { index: true, fetch: 2 });
      const at = (day: string) => `2026-10-${day}T00:00:00Z`;
      for (const [n, content, from] of [
        [1, "budget plan review", at("20")],
        [2, "budget plan", at("01")],
        [3, "budget plan", at("10")],
        [4, "budget", at("15")],
      ] as const) {
        const { event } = await env.plane.write(
          WRITER,
          item(n, { scope: "team:a", owner: WRITER.id, content, valid_from: from }),
          AT,
        );
        expect(event.decision, event.reason).toBe("allow");
      }
      // The item with every word retired: it takes no place of the cut.
      const first = (await env.plane.readById(WRITER, id(1), { at: AT })).items[0] as MemoryItem;
      const retired = await env.plane.write(
        WRITER,
        { ...first, version: first.version + 1, status: "retired" } as MemoryItem,
        AT,
      );
      expect(retired.event.decision, retired.event.reason).toBe("allow");
      const cut = await env.plane.guard(READER, { question: "budget plan review", k: 10, at: AT });
      expect(cut.items.map((i) => i.id)).toEqual([id(3), id(2)]);
      expect(readGuard(cut.event)).toMatchObject({ cut: null, fetch: { limit: 2 } });
      expect(cut.event.reason).toMatch(/; guard; fetch cut at 2$/);
      // No cut: no clause, and the reason parses as any guard's.
      const whole = await env.plane.guard(READER, { question: "review", k: 10, at: AT });
      expect(whole.items).toEqual([]);
      expect(whole.event.reason).toMatch(/; guard$/);
      expect(readGuard(whole.event)).toEqual({ cut: null });
      // The cap's cut and the fetch's together.
      const both = await env.plane.guard(READER, { question: "budget plan", k: 1, at: AT });
      expect(both.items.map((i) => i.id)).toEqual([id(3)]);
      expect(both.event.reason).toMatch(/; guard; fetch cut at 2; cut to 1 of 2$/);
      expect(readCounts(both.event)).not.toBeNull();
    });

    // Card GV52 (card GV5's final review, point 1): only retired items beyond
    // the fetch's limit is no cut, since the read filter removes them anyway.
    test("a fetch that leaves out only retired items states no cut", async () => {
      const env = envOn(backend.migrated(), { index: true, fetch: 2 });
      for (const [n, content] of [
        [1, "budget plan"],
        [2, "budget plan"],
        [3, "budget notes"],
      ] as const) {
        const { event } = await env.plane.write(
          WRITER,
          item(n, { scope: "team:a", owner: WRITER.id, content }),
          AT,
        );
        expect(event.decision, event.reason).toBe("allow");
      }
      const third = (await env.plane.readById(WRITER, id(3), { at: AT })).items[0] as MemoryItem;
      const retired = await env.plane.write(
        WRITER,
        { ...third, version: third.version + 1, status: "retired" } as MemoryItem,
        AT,
      );
      expect(retired.event.decision, retired.event.reason).toBe("allow");
      const g = await env.plane.guard(READER, { question: "budget", k: 10, at: AT });
      expect(g.items.map((i) => i.id).sort()).toEqual([id(1), id(2)]);
      expect(g.event.reason).toMatch(/; guard$/);
      expect(readGuard(g.event)).toEqual({ cut: null });
    });

    // Card GV52's points for card GV7 (row 37): valid_from is ordered as an
    // instant on both backends, so '.500Z' is later than 'Z' of the same
    // second, though it sorts before it as text.
    test("card GV7: the fetch orders valid_from as an instant, within one second too", async () => {
      const env = envOn(backend.migrated(), { index: true, fetch: 1 });
      for (const [n, from] of [
        [1, "2026-10-10T00:00:00Z"],
        [2, "2026-10-10T00:00:00.500Z"],
        [3, "2026-10-10T00:00:00.05Z"],
      ] as const) {
        const { event } = await env.plane.write(
          WRITER,
          item(n, { scope: "team:a", owner: WRITER.id, content: "budget plan", valid_from: from }),
          AT,
        );
        expect(event.decision, event.reason).toBe("allow");
      }
      const g = await env.plane.guard(READER, { question: "budget plan", k: 10, at: AT });
      expect(g.items.map((i) => i.id)).toEqual([id(2)]);
      expect(g.complete).toBe(false);
      expect(g.cut).toEqual({
        rule: "engram/guard/fetch-limit",
        stage: "fetch",
        fetched: 1,
        ranked: 1,
      });
    });

    // Card GV52's points for card GV7 (row 34, gv5-finding-fetch-cut): an
    // item the read filter will refuse at the guard's times (past its own
    // ttl, past its rule's ttl (30 days from its valid_from), outside its validity window, or reached
    // through a grant whose class fails) takes no place of the cut.
    test("card GV7: an item past its ttl, outside its validity or under a failing grant takes no place of the fetch's cut", async () => {
      const policy = testPolicy({
        retention: [
          { scope: "team", class: "semantic", ttl: 86_400 * 30, budget: null, eviction: "recency" },
        ],
      });
      const env = envOn(backend.migrated(), { index: true, fetch: 1, policy });
      const writes: MemoryItem[] = [
        // Every word, each refused by the filter at AT for its own reason.
        item(1, {
          scope: "team:a",
          owner: WRITER.id,
          content: "budget plan review",
          valid_to: "2026-10-20T00:00:00Z",
        }),
        item(2, { scope: "team:a", owner: WRITER.id, content: "budget plan review", ttl: 86_400 }),
        item(3, {
          scope: "team:a",
          owner: WRITER.id,
          content: "budget plan review",
          valid_from: "2026-09-01T00:00:00Z",
        }),
        item(4, {
          scope: "team:b",
          owner: WRITER.id,
          content: "budget plan review",
          grants: [
            { to: READER.id, class: "procedural", mode: "read", expires: "2027-01-01T00:00:00Z" },
          ],
        }),
        // One word, live.
        item(5, { scope: "team:a", owner: WRITER.id, content: "budget" }),
      ];
      for (const w of writes) {
        const { event } = await env.plane.write(WRITER, w, AT);
        expect(event.decision, `${w.id}: ${event.reason}`).toBe("allow");
      }
      const g = await env.plane.guard(READER, { question: "budget plan review", k: 10, at: AT });
      expect(g.items.map((i) => i.id)).toEqual([id(5)]);
      expect(g.complete).toBe(true);
      expect(g.cut).toBeNull();
      expect(g.event?.reason).toMatch(/; guard$/);
    });

    // Card GV52 (card GV5's final review, point 5): a guard over a retriever's
    // candidates on a plane built with the text index reads those ids alone.
    test("a guard over candidates on an indexed plane never asks the index", async () => {
      const recorded = recording(backend.migrated());
      const env = envOn(recorded.db, { index: true });
      await seed(env, corpus(71, 5));
      const before = recorded.seen.length;
      const g = await env.plane.guard(READER, {
        question: "release freeze budget",
        candidates: [id(1), id(2)],
        at: AT,
      });
      expect(g.event.op).toBe("read");
      expect(recorded.seen.slice(before)).toEqual([]);
      // Without candidates the same guard does ask it.
      await env.plane.guard(READER, { question: "release freeze budget", at: AT });
      expect(recorded.seen.length).toBeGreaterThan(before);
    });

    // Card GV35's second review, superseding card GV5's answer (every reached
    // item): since that card a guard is asked whole prompts, and "why?" is one.
    test("a question with no indexed word (common words or symbols alone) offers nothing, whole and recorded, whatever the asker reaches", async () => {
      const items = corpus(61, 5);
      const env = envOn(backend.migrated(), { index: true });
      await seed(env, items);
      for (const question of ["what is the", "Why?", "do it", "and then?", "???", "\u{1F44D}"]) {
        const before = env.plane.events().length;
        const g = await env.plane.guard(READER, { question, k: 100, at: AT });
        expect(g.items, question).toEqual([]);
        expect(g.explanations).toEqual([]);
        expect(g).toMatchObject({ filtered: 0, complete: true, cut: null });
        // One read event all the same: the guard decided.
        expect(env.plane.events()).toHaveLength(before + 1);
        expect(g.event?.reason).toMatch(/^returned 0 of 0 candidates; .*; guard$/);
        // One word more and the same guard answers.
        const asked = await env.plane.guard(READER, { question: `${question} release`, at: AT });
        expect(asked.items.length, question).toBeGreaterThan(0);
      }
      // A plain read of the same plane keeps its own match, and so does a
      // guard over a retriever's candidates, which matches nothing itself.
      expect((await env.plane.read(READER, { at: AT })).items.length).toBeGreaterThan(0);
      const own = await env.plane.guard(READER, { question: "why?", candidates: [id(1)], at: AT });
      expect(own.items.map((i) => i.id)).toEqual([id(1)]);
    });

    test("a guard with no indexed word reads the same rows over a small and a large reach, a withhold in force or not", async () => {
      const rowsOver = async (n: number, withheld: boolean) => {
        const inner = backend.migrated();
        let rows = 0;
        let on = false;
        const db: Db = {
          dialect: inner.dialect,
          exec: (sql) => inner.exec(sql),
          transaction: (fn) => inner.transaction(fn),
          ...forwardSnapshot(inner),
          close: () => inner.close(),
          prepare: (sql) => {
            const s = inner.prepare(sql);
            return {
              run: (...p) => s.run(...p),
              get: (...p) => {
                const r = s.get(...p);
                if (on && r !== undefined) rows += 1;
                return r;
              },
              all: (...p) => {
                const r = s.all(...p);
                if (on) rows += r.length;
                return r;
              },
            };
          },
        };
        const env = envOn(db, { index: true });
        await seed(
          env,
          Array.from({ length: n }, (_, i) => ({
            by: WRITER,
            item: item(i + 1, {
              scope: "team:a",
              owner: WRITER.id,
              content: `release note ${i}`,
            }),
          })),
        );
        if (withheld) {
          // An item WRITER granted to the reader, then kept back (card TW11).
          const own = { scope: WRITER.id, owner: WRITER.id, content: "release", grants: [GRANT] };
          await seed(env, [{ by: WRITER, item: item(500, own) }]);
          const held = await env.plane.withhold(WRITER, { item_id: id(500) }, AT);
          expect(held.decision, held.event.reason).toBe("allow");
        }
        // The reach is resolved once and kept (card GV4), so what is counted
        // is what the question costs.
        await env.plane.guard(READER, { question: "release", at: AT });
        const lists = reachWork(db).materialised;
        const counted: number[] = [];
        for (const question of ["why?", "???"]) {
          rows = 0;
          on = true;
          const g = await env.plane.guard(READER, { question, at: AT });
          on = false;
          expect(g.items).toEqual([]);
          counted.push(rows);
        }
        const listed = reachWork(db).materialised - lists;
        db.close();
        return { counted, listed };
      };
      for (const withheld of [false, true]) {
        const small = await rowsOver(4, withheld);
        const large = await rowsOver(60, withheld);
        expect(large.counted, `withheld ${withheld}`).toEqual(small.counted);
        // With a withhold in force the kept reach is filtered in memory for
        // every read and guard (items.ts), reading no row.
        if (!withheld) expect(large.listed).toBe(0);
        expect(Math.max(...large.counted)).toBeLessThan(20);
      }
    }, 120_000);

    test("a fetch limit that is not a whole number is refused", async () => {
      const bad = envOn(backend.migrated(), { index: true, fetch: 0 });
      await expect(bad.plane.guard(READER, { question: "release", at: AT })).rejects.toBeInstanceOf(
        InvalidCallError,
      );
    });
  });
});
