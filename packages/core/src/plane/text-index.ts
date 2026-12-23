// The plane's text index (card GV5; ADR 0072 decisions 7, 8 and 11; ADR 0073
// decision 8; docs/tasks/govern-plan.md section 5, stage 2). A projection of
// the log, kept beside the items table in appendEvent's transaction and
// recomputed by rebuild(), over which Plane.guard finds its candidates when
// the plane is built with `retrieval: { pipeline: "index" }`, without asking
// the store and without reading an item outside the asker's reach.
//
// The match is a stated word match, not plane/retrieve.ts's substring match,
// which Plane.read keeps with its bytes:
//
// - the tokeniser (wordTerms): the text lower-cased, decomposed (NFKD) with
//   every combining mark removed, so "Café" and "cafe" are one word, then
//   split on every run of characters that are neither a letter nor a number
//   (Unicode \p{L} and \p{N}); words longer than MAX_TERM_LENGTH are dropped;
//   no stemming, no synonyms. Structured content is matched by its JSON text,
//   as the substring match matches it.
// - the stopword list (TEXT_INDEX_STOPWORDS): one list for both backends,
//   written for this card, dropped from the indexed words and the question.
//
// The plane tokenises, never the database: both backends store the words the
// tokeniser gave, so they hold the same postings and return the same
// candidates. On SQLite the index is an FTS5 table, contentless (it keeps no
// copy of the text) with deletes and secure-delete on, under FTS5's `ascii`
// tokenizer, which leaves the plane's words as they are (each is letters and
// numbers only, and lower case). On Postgres it is a posting table under a
// btree key (posting, item), the inverted index a GIN index would hold,
// sought per posting at every size: a tsvector under GIN was planned as a
// scan of the table below some tens of thousands of rows, before and after
// ANALYZE (decision entry 2026-12-23-gv5-decision-layout).
//
// Partitioned by scope (decision entry 2026-12-23-gv5-decision-layout): every
// posting is a word prefixed by its item's partition, the hex of its scope's
// UTF-8 and the letter x, which no hex digit is, so `team:core` and `release`
// index as 7465616d3a636f7265xrelease. A query names only the postings of the
// partitions it may read (the asker's readable member scopes, card GV3's
// columns), so no posting of an item in another scope is read: in a scope's
// prefixed word lies exactly the list of that scope's items holding the word,
// what a table per scope would hold, in one table. Card GV10 adds the level
// and category to the partition. An item reached through a grant outside
// those scopes is matched by the plane over its content, which the reach
// already reads whole; an item withheld from the asker (card TW11) inside a
// reached partition is filtered after the fetch (its postings are read; the
// plan's section 9 claims no timing parity for it), and the fetch is refilled
// past it, so what a guard is offered never depends on another's withhold.
//
// Under erasure.mode shred (decision entry 2026-12-23-gv5-decision-shred) the
// index holds no plaintext of a sealed item: its row says it is sealed and
// carries no word, and a guard matches such items over the opened projection,
// so person-scope matching under shred stays linear in the asker's own
// person scope. A plaintext index would outlive the shredded key.
//
// The fetch is ranked with a limit (TEXT_INDEX_FETCH_DEFAULT, or the plane's
// `retrieval.fetch`): the items holding most of the question's words first,
// ties by id, the stage where card GV7's recall knob acts. The rank is the
// number of distinct question words an item holds, so every item's relevance
// is explained term by term (ADR 0009's components; AGENTS.md, "What not to
// do"): each matched word contributes one share of the question's words.
import { sealedContentText } from "../crypto/sealed.ts";
import type { Db } from "../db/db.ts";
import type { MemoryItem } from "../schema.ts";

/**
 * The stopword list of the guard's word match, one for both backends: English
 * function words, question words and the fragments an apostrophe leaves
 * ("it's" splits into "it" and "s"). Written for card GV5, sorted.
 */
export const TEXT_INDEX_STOPWORDS: readonly string[] = [
  "a",
  "about",
  "am",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "been",
  "but",
  "by",
  "d",
  "did",
  "do",
  "does",
  "for",
  "from",
  "had",
  "has",
  "have",
  "he",
  "her",
  "his",
  "how",
  "i",
  "if",
  "in",
  "into",
  "is",
  "it",
  "its",
  "ll",
  "m",
  "me",
  "my",
  "of",
  "on",
  "or",
  "our",
  "re",
  "s",
  "she",
  "so",
  "t",
  "than",
  "that",
  "the",
  "their",
  "them",
  "then",
  "there",
  "these",
  "they",
  "this",
  "those",
  "to",
  "us",
  "ve",
  "was",
  "we",
  "were",
  "what",
  "when",
  "where",
  "which",
  "who",
  "whom",
  "why",
  "will",
  "with",
  "would",
  "you",
  "your",
];
const STOP = new Set(TEXT_INDEX_STOPWORDS);

/** Words longer than this many UTF-16 code units are neither indexed nor asked for. */
export const MAX_TERM_LENGTH = 128;

/** The fetch's limit M when the plane names none (card GV7's deadline sets it later). */
export const TEXT_INDEX_FETCH_DEFAULT = 1000;

const MARKS = /\p{M}+/gu;
const SEPARATORS = /[^\p{L}\p{N}]+/u;

/** The stated tokeniser's words of `text`, stopwords dropped, each once, in the order first met. */
export function wordTerms(text: string): string[] {
  const out = new Set<string>();
  for (const w of text.toLowerCase().normalize("NFKD").replace(MARKS, "").split(SEPARATORS))
    if (w !== "" && w.length <= MAX_TERM_LENGTH && !STOP.has(w)) out.add(w);
  return [...out];
}

/** The text an item's content is matched by: a string as it is, structured content as its JSON text. */
export const contentText = (content: unknown): string =>
  typeof content === "string" ? content : JSON.stringify(content);

/** The words of an item's content (wordTerms of contentText). */
export const contentTerms = (content: unknown): string[] => wordTerms(contentText(content));

/** The question's words an item holds, in the question's order. */
export function matchedTerms(content: unknown, terms: readonly string[]): string[] {
  if (terms.length === 0) return [];
  const held = new Set(contentTerms(content));
  return terms.filter((t) => held.has(t));
}

/**
 * The score components of a word match: `term:<word>` for each matched word,
 * each one share of the question's words, so they sum to the item's share
 * and the total of its components is its score (ADR 0009). None for none.
 */
export function termComponents(
  matched: readonly string[],
  terms: readonly string[],
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const t of matched) out[`term:${t}`] = 1 / terms.length;
  return out;
}

/** A scope's partition: the hex of its UTF-8, which holds no x. */
export const partitionOf = (scope: string): string => Buffer.from(scope, "utf8").toString("hex");

/** The posting of `word` in `scope`'s partition, as both backends store it. */
export const postingOf = (scope: string, word: string): string => `${partitionOf(scope)}x${word}`;

/** The postings of an item's content in its scope's partition. */
export const postingsOf = (scope: string, content: unknown): string[] =>
  contentTerms(content).map((w) => postingOf(scope, w));

/** Whether a stored item's content is sealed (crypto/sealed.ts): such content is never indexed. */
export const isSealedContent = (content: unknown): boolean => sealedContentText(content) !== null;

/** A posting as one FTS5 query string (a posting is letters and numbers only, so quoting suffices). */
const ftsString = (posting: string) => `"${posting}"`;

/**
 * Keeps the index row of the item `after` (as stored, possibly sealed),
 * whose projected state before this event was `before` (as stored too), in
 * the caller's transaction (events.ts project). A version whose scope and
 * stored content are unchanged changes nothing here. `before` says whether
 * the item has a row (every projected item has one) and whether that row
 * holds words (none for sealed content), so no statement reads the row
 * first: a new item costs two statements, a changed one three.
 */
export function indexVersion(db: Db, before: MemoryItem | undefined, after: MemoryItem): void {
  if (
    before !== undefined &&
    before.scope === after.scope &&
    JSON.stringify(before.content) === JSON.stringify(after.content)
  )
    return;
  const sealed = isSealedContent(after.content);
  const postings = sealed ? [] : postingsOf(after.scope, after.content);
  // Words were indexed for the version before only when it was in the clear.
  const hadWords = before !== undefined && !isSealedContent(before.content);
  if (db.dialect === "postgres") {
    db.prepare(
      `INSERT INTO item_text_rows (item_id, scope, sealed) VALUES (?, ?, ?)
       ON CONFLICT (item_id) DO UPDATE SET scope = excluded.scope, sealed = excluded.sealed`,
    ).run(after.id, after.scope, sealed ? 1 : 0);
    if (hadWords) db.prepare("DELETE FROM item_text WHERE item_id = ?").run(after.id);
    if (postings.length > 0)
      db.prepare(
        `INSERT INTO item_text (posting, item_id)
         SELECT t.value, CAST(? AS text) FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value)`,
      ).run(after.id, JSON.stringify(postings));
    return;
  }
  const insert = () =>
    db
      .prepare("INSERT INTO item_text_rows (item_id, scope, sealed) VALUES (?, ?, ?) RETURNING n")
      .get(after.id, after.scope, sealed ? 1 : 0);
  // A changed item's row keeps its number, the FTS5 rowid of its words; a
  // row a log somehow lacks is made rather than left missing.
  const row =
    before === undefined
      ? insert()
      : (db
          .prepare("UPDATE item_text_rows SET scope = ?, sealed = ? WHERE item_id = ? RETURNING n")
          .get(after.scope, sealed ? 1 : 0, after.id) ?? insert());
  const n = Number(row?.n);
  // Secure-delete takes the old words out of the index's pages at once.
  if (hadWords) db.prepare("DELETE FROM item_text WHERE rowid = ?").run(n);
  if (!sealed)
    db.prepare("INSERT INTO item_text (rowid, terms) VALUES (?, ?)").run(n, postings.join(" "));
}

/**
 * Removes the index row of an erased item, `before` as it was stored
 * (events.ts project), in the caller's transaction.
 */
export function unindex(db: Db, before: MemoryItem): void {
  const hadWords = !isSealedContent(before.content);
  if (db.dialect === "postgres") {
    if (hadWords) db.prepare("DELETE FROM item_text WHERE item_id = ?").run(before.id);
    db.prepare("DELETE FROM item_text_rows WHERE item_id = ?").run(before.id);
    return;
  }
  const row = db.prepare("DELETE FROM item_text_rows WHERE item_id = ? RETURNING n").get(before.id);
  if (row !== undefined && hadWords)
    db.prepare("DELETE FROM item_text WHERE rowid = ?").run(Number(row.n));
}
/** Empties the index, for rebuild() to fill again as it projects every event. */
export function clearTextIndex(db: Db): void {
  db.exec(
    db.dialect === "sqlite"
      ? "INSERT INTO item_text (item_text) VALUES ('delete-all')"
      : "DELETE FROM item_text",
  );
  db.exec("DELETE FROM item_text_rows");
}

/**
 * After an offboarding's deletions (offboard.ts), on SQLite: FTS5's segments
 * merged into one, so no word of an erased item survives in a segment's
 * pages (secure-delete already removed each from its doclist). Postgres keeps
 * a deleted row as a dead tuple until a vacuum, as it keeps every other
 * erased row; the offboarding's report says so of the log's pages.
 */
export function mergeTextIndex(db: Db): void {
  if (db.dialect === "sqlite") db.exec("INSERT INTO item_text (item_text) VALUES ('optimize')");
}

const marks = (n: number) => Array.from({ length: n }, () => "?").join(", ");

/**
 * The fetch: the items of `scopes`' partitions holding at least one of
 * `terms`, each with how many distinct terms it holds, most first, ties by
 * id, at most `limit`. Only the postings of those partitions are read.
 */
export function fetchIndexed(
  db: Db,
  scopes: readonly string[],
  terms: readonly string[],
  limit: number,
): { id: string; hits: number }[] {
  if (scopes.length === 0 || terms.length === 0) return [];
  const postings = scopes.flatMap((s) => terms.map((t) => postingOf(s, t)));
  const out = (rows: Record<string, unknown>[]) =>
    rows.map((r) => ({ id: String(r.item_id), hits: Number(r.hits) }));
  if (db.dialect === "postgres")
    // Each posting a lateral seek of the posting table's key, kept apart by
    // OFFSET 0, so it is planned as a seek whatever the statistics say.
    return out(
      db
        .prepare(
          `SELECT p.item_id, count(*) AS hits FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS q(value)
           CROSS JOIN LATERAL (SELECT item_id FROM item_text WHERE posting = q.value COLLATE "C" OFFSET 0) p
           GROUP BY p.item_id ORDER BY hits DESC, p.item_id LIMIT ?`,
        )
        .all(JSON.stringify(postings), limit),
    );
  return out(
    db
      .prepare(
        `SELECT r.item_id, count(*) AS hits FROM json_each(?) AS q
         JOIN item_text ON item_text MATCH q.value JOIN item_text_rows r ON r.n = item_text.rowid
         GROUP BY r.item_id ORDER BY hits DESC, r.item_id LIMIT ?`,
      )
      .all(JSON.stringify(postings.map(ftsString)), limit),
  );
}

/** The items of `scopes` whose stored content is sealed, so the index holds no word of them. */
export function sealedIn(db: Db, scopes: readonly string[]): string[] {
  if (scopes.length === 0) return [];
  return db
    .prepare(
      `SELECT item_id FROM item_text_rows WHERE sealed = 1 AND scope IN (${marks(scopes.length)})`,
    )
    .all(...scopes)
    .map((r) => String(r.item_id));
}

/** Rows a fill or a check reads at a time. */
const BATCH = 500;

/**
 * Migration 15's fill (card GV5): one row per projected item, from the items
 * as stored, a batch at a time.
 */
export function fillTextIndex(db: Db): void {
  const page = db.prepare(`SELECT id, body FROM items WHERE id > ? ORDER BY id LIMIT ${BATCH}`);
  for (let after = ""; ; ) {
    const rows = page.all(after);
    for (const r of rows) indexVersion(db, undefined, JSON.parse(String(r.body)) as MemoryItem);
    if (rows.length < BATCH) break;
    after = String(rows[rows.length - 1]?.id);
  }
}

/** What engram doctor reports of the index (card GV5). */
export interface TextIndexState {
  /** Whether the log holds the index's tables (migration 15). */
  exists: boolean;
  /** Its rows: one per projected item. */
  rows: number;
  /** Of those, the items whose content is sealed, which hold no word. */
  sealed: number;
  /** The projected items in all. */
  items: number;
  /** The projected items with no row, and the rows of no projected item, by id. */
  missing: number;
  stray: number;
  /** Whether every projected item has its row and no other row is held. */
  agrees: boolean;
}

/** The index against the projection, read a batch at a time: for engram doctor, never on a guard's path. */
export function textIndexState(db: Pick<Db, "dialect" | "prepare">): TextIndexState {
  const table =
    db.dialect === "sqlite"
      ? db
          .prepare(
            "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'item_text_rows'",
          )
          .get()
      : db
          .prepare(
            "SELECT table_name AS name FROM information_schema.tables WHERE table_schema = current_schema() AND table_name = 'item_text_rows'",
          )
          .get();
  const items = Number(db.prepare("SELECT count(*) AS n FROM items").get()?.n ?? 0);
  if (table === undefined)
    return { exists: false, rows: 0, sealed: 0, items, missing: items, stray: 0, agrees: false };
  const rows = Number(db.prepare("SELECT count(*) AS n FROM item_text_rows").get()?.n ?? 0);
  const sealed = Number(
    db.prepare("SELECT count(*) AS n FROM item_text_rows WHERE sealed = 1").get()?.n ?? 0,
  );
  const missing = Number(
    db
      .prepare(
        "SELECT count(*) AS n FROM items i WHERE NOT EXISTS (SELECT 1 FROM item_text_rows r WHERE r.item_id = i.id)",
      )
      .get()?.n ?? 0,
  );
  const stray = Number(
    db
      .prepare(
        "SELECT count(*) AS n FROM item_text_rows r WHERE NOT EXISTS (SELECT 1 FROM items i WHERE i.id = r.item_id)",
      )
      .get()?.n ?? 0,
  );
  return {
    exists: true,
    rows,
    sealed,
    items,
    missing,
    stray,
    agrees: missing === 0 && stray === 0,
  };
}
