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
// - the tokeniser (wordTerms): the text decomposed (NFKD), then lower-cased,
//   with every combining mark removed and the final sigma folded into the
//   medial one (card GV19), so "Café" and "cafe" are one word, "ΟΔΟΣ" and
//   "οδος" are one word, and mathematical bold "𝐇𝐞𝐥𝐥𝐨" is "hello", then
//   split on every run of characters that are neither a letter nor a number
//   (Unicode \p{L} and \p{N}); words longer than MAX_TERM_LENGTH are dropped;
//   no stemming, no synonyms. Structured content is matched by its JSON text,
//   as the substring match matches it.
// - the stopword list (TEXT_INDEX_STOPWORDS): one list for both backends,
//   written for this card, dropped from the indexed words and the question.
//   A question left with no word ("why?", "do it", a symbol alone) asks for
//   nothing, so a guard offers no item for it (card GV35's second review,
//   which replaced card GV5's answer, every item in reach): since that card
//   a guard is asked whole prompts, unasked.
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
// Partitioned by scope (decision entry 2026-12-23-gv5-decision-layout), and
// since card GV10 by class and stated label too: every posting is a word
// prefixed by its item's partition (partitionOf: the hex of its scope's,
// class's, stated level's and stated category's UTF-8, joined by y) and the
// letter x, which no hex digit is, so `team:core`'s unlabelled semantic items
// index `release` as 7465616d3a636f7265y73656d616e746963yyxrelease. A query
// names only the postings of the partitions it may read (the partitions of
// the items in the asker's readable member scopes that its reach, cleared
// for its purpose, holds; card GV3's columns), so no posting of an item in
// another scope, or above the asker's clearance, is read: in a partition's
// prefixed word lies exactly the list of that partition's items holding the
// word, what a table per partition would hold, in one table. The class is in
// the partition because a default level is per scope level and class
// (policy/clearance.ts), so the items of one partition are cleared alike for
// every reader but their owners; an asker's own item in a partition it is
// not cleared for as anyone else's reader is matched by the plane over its
// content, as a granted item is, so that partition's postings, which hold
// others' items too, are never read. An item reached through a grant outside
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
// person scope. A plaintext index would outlive the shredded key, and so
// would an explanation row naming a matched word: an item whose content may
// be stored sealed is explained by the places of the question's words it
// holds (`term#<n>`), never the words (termComponents; review of card GV5).
//
// The fetch is ranked with a limit (TEXT_INDEX_FETCH_DEFAULT, or the plane's
// `retrieval.fetch`, lowered under a guard's deadline: card GV7's recall
// knob, plane/read.ts deadlineFetchLimit), in fetchOrder: live items first
// (active, within their own and their rule's ttl, within their validity
// window at the guard's times: an item the read filter will refuse takes no
// place of the cut; card GV7, card GV52's points), then the most question
// words held, then the latest valid_from compared as an instant (instantKey,
// the same on both backends), then id. A guard whose fetch left out an
// active matching item in the asker's reach says so in its reason (`; fetch
// cut at <m>`, read-reason.ts, before any cap's `; cut to <k> of <n>`); only
// retired items left out is no cut (card GV52). The rank is the number of
// distinct question words an item holds, so every item's relevance is
// explained term by term (ADR
// 0009's components; AGENTS.md, "What not to do"): each matched word
// contributes one share of the question's words.
import { sealedContentText } from "../crypto/sealed.ts";
import type { Db, Param } from "../db/db.ts";
import { numberOf, storedNumber } from "../db/stored-json.ts";
import { withoutEnd } from "../ends.ts";
import type { MemoryItem } from "../schema.ts";
import { compareTimestamps } from "../time.ts";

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

/** The fetch's limit M when the plane names none; a guard's deadline lowers it (card GV7). */
export const TEXT_INDEX_FETCH_DEFAULT = 1000;

const MARKS = /\p{M}+/gu;
const SEPARATORS = /[^\p{L}\p{N}]+/u;
const FINAL_SIGMA = /ς/g;

/** The stated tokeniser's words of `text`, stopwords dropped, each once, in the order first met. */
export function wordTerms(text: string): string[] {
  const out = new Set<string>();
  // Decomposed first and lower-cased after (review of card GV5): a
  // compatibility character decomposes to capitals (mathematical bold
  // "𝐇𝐞𝐥𝐥𝐨" to "Hello", "㎁" to "nA"), which a fold before the
  // decomposition would keep. Decomposed again after the fold, so a lower
  // case that brings a mark (none in Unicode 16 after NFKD) loses it too.
  // The final sigma folded into the medial one (card GV19, closing card
  // GV52's row 40): JavaScript lower-cases a capital sigma by its context
  // (Unicode's Final_Sigma), which a digit or a mark after it changes, so
  // "ΟΔΟΣ1" and "οδοσ1" were two words; folded, as Unicode case folding
  // folds them, the word no longer depends on where it stands.
  const folded = text
    .normalize("NFKD")
    .toLowerCase()
    .replace(FINAL_SIGMA, "σ")
    .normalize("NFKD")
    .replace(MARKS, "");
  for (const w of folded.split(SEPARATORS))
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
 * For an item whose content may be stored sealed (`sealed`; crypto/sealed.ts
 * sealableOn) the key is `term#<n>` instead, n the word's place among the
 * question's words from 1: the explanation row the log keeps then holds no
 * word of sealed content, which would outlive a shredded key (review of card
 * GV5), and the asker, who holds its own question, reads the word back from
 * it (TERM_POSITION; memory_guard's `matched`).
 */
export function termComponents(
  matched: readonly string[],
  terms: readonly string[],
  sealed = false,
): Record<string, number> {
  const out: Record<string, number> = {};
  // Each word's first place, found once for all of them (card GV66).
  const places = new Map<string, number>();
  if (sealed) for (const [i, t] of terms.entries()) if (!places.has(t)) places.set(t, i);
  for (const t of matched)
    out[sealed ? `term#${(places.get(t) ?? -1) + 1}` : `term:${t}`] = 1 / terms.length;
  return out;
}

/**
 * An indexed candidate's total from its hit count (card GV51): the sum of its
 * components, `{...termComponents(matched, terms, sealed), ...rest}` added up
 * from 0 in their order, made by the same float additions without the
 * matched words: `1 / terms.length` once for each of the `hits` words, then
 * each of `rest` (scoreComponents) in its order. A term key is never an
 * integer-like key, so the components keep that order. So a ranking needs
 * the components, which tokenise the content again, only for the items it
 * shows.
 */
export function totalFromHits(
  hits: number,
  terms: number,
  rest: Readonly<Record<string, number>>,
): number {
  let total = 0;
  for (let i = 0; i < hits; i++) total += 1 / terms;
  for (const v of Object.values(rest)) total += v;
  return total;
}

/** A `term#<n>` component's key: the place of a question word, from 1, in a sealed item's explanation. */
export const TERM_POSITION = /^term#([1-9][0-9]*)$/;

/**
 * The question's words an explanation's components name (card GV5): a
 * `term:<word>` key's word, and a `term#<n>` key's n-th word of `question`
 * under the stated tokeniser, in the order of the components; none on a read
 * without the text index.
 */
export function termsNamed(components: Record<string, number>, question: string): string[] {
  const words = wordTerms(question);
  return Object.keys(components).flatMap((k) => {
    if (k.startsWith("term:")) return [k.slice("term:".length)];
    const m = TERM_POSITION.exec(k);
    const w = m === null ? undefined : words[Number(m[1]) - 1];
    return w === undefined ? [] : [w];
  });
}

const hex = (text: string): string => Buffer.from(text, "utf8").toString("hex");

/** A scope's part of a partition: the hex of its UTF-8, which holds no x or y. */
export const scopePartOf = (scope: string): string => hex(scope);

/** The fields of an item its partition is made of (card GV10). */
export type Partitioned = Pick<MemoryItem, "scope" | "class"> &
  Partial<Pick<MemoryItem, "sensitivity" | "category">>;

/**
 * An item's partition (card GV10): its scope, its class, its stated level and
 * its stated category, each as the hex of its UTF-8, joined by the letter y
 * (no hex digit, and not the x that ends a partition): `team:core`'s semantic
 * unlabelled items are 7465616d3a636f7265y73656d616e746963yy. Every input of
 * an item's effective label under any policy (policy/clearance.ts: the
 * default is per scope level and class, applied at read) is in it, so the
 * items of one partition are cleared alike for every reader but their
 * owners, and a guard asks only for the partitions it is cleared for.
 */
export const partitionOf = (item: Partitioned): string =>
  `${hex(item.scope)}y${hex(item.class)}y${hex(item.sensitivity ?? "")}y${hex(item.category ?? "")}`;

/** The posting of `word` in `partition` (partitionOf), as both backends store it. */
export const postingOf = (partition: string, word: string): string => `${partition}x${word}`;

/** The postings of an item's content in its partition. */
export const postingsOf = (item: Partitioned, content: unknown): string[] => {
  const partition = partitionOf(item);
  return contentTerms(content).map((w) => postingOf(partition, w));
};

/** Whether a stored item's content is sealed (crypto/sealed.ts): such content is never indexed. */
export const isSealedContent = (content: unknown): boolean => sealedContentText(content) !== null;

/** A posting as one FTS5 query string (a posting is letters and numbers only, so quoting suffices). */
const ftsString = (posting: string) => `"${posting}"`;

/** Whether two versions of an item have one index row: their partition and stored content are the same. */
const sameWords = (before: MemoryItem, after: MemoryItem): boolean =>
  partitionOf(before) === partitionOf(after) &&
  JSON.stringify(before.content) === JSON.stringify(after.content);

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
  if (before !== undefined && sameWords(before, after)) return;
  const sealed = isSealedContent(after.content);
  const postings = sealed ? [] : postingsOf(after, after.content);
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

/**
 * Has the server run what the transaction has sent it so far. The Postgres
 * handle holds up to 256 writes and sends them with the next statement that
 * needs an answer (card GV21), and all of one exchange share one wait for it,
 * so a fill's large statements, held together, passed it however small each.
 */
const settle = (db: Db): void => {
  db.prepare("SELECT 1 AS settled").get();
};

/** The pages of postings one statement of a clear deletes on Postgres: 16 MB, some 100,000 postings. */
const CLEAR_PAGES = 2_000;

/**
 * Empties the index, for rebuild() to fill again as it projects every event.
 * On Postgres a range of its pages at a time (card GV67's review): one DELETE
 * of eight million postings passed the statement's 30 seconds, and an open
 * that has to make the index again would then fail each time. Never a
 * TRUNCATE, under which a guard's read snapshot would find the index empty.
 */
export function clearTextIndex(db: Db): void {
  if (db.dialect === "sqlite") db.exec("INSERT INTO item_text (item_text) VALUES ('delete-all')");
  else {
    const size = db
      .prepare(
        "SELECT pg_relation_size('item_text') / CAST(current_setting('block_size') AS bigint) AS pages",
      )
      .get();
    // The log's lock is held, so no page is added meanwhile.
    for (let from = 0; from < Number(size?.pages); from += CLEAR_PAGES) {
      db.exec(
        `DELETE FROM item_text WHERE ctid >= '(${from},0)'::tid AND ctid < '(${from + CLEAR_PAGES},0)'::tid`,
      );
      settle(db);
    }
  }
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
 * One item a fetch offers: its id, how many distinct question words it
 * holds, whether it is live at the guard's times (active, within its ttl
 * and within its validity window: what the read filter asks of an item in a
 * scope the asker may read; card GV7) and its valid_from.
 */
export interface Fetched {
  id: string;
  hits: number;
  live: boolean;
  valid_from: string;
}

/**
 * The fetch's order (review of card GV5; card GV7): live items first, so an
 * item the read filter will refuse (retired, past its ttl, outside its
 * validity window) takes no place of the cut; then the most question words
 * held; then the latest valid_from, the time the ranking's recency is judged
 * by (retrieve.ts scoreComponents), compared as an instant; then the id, by
 * its code units, as both backends' ORDER BY compares it ("C" on Postgres).
 */
export function fetchOrder(a: Fetched, b: Fetched): number {
  const byCode = (x: string, y: string) => (x < y ? -1 : x > y ? 1 : 0);
  return (
    Number(b.live) - Number(a.live) ||
    b.hits - a.hits ||
    compareTimestamps(b.valid_from, a.valid_from) ||
    byCode(a.id, b.id)
  );
}

/**
 * A timestamp's sort key (card GV7; card GV52's row 37): its first nineteen
 * characters (to the second), then its fraction's digits with trailing zeros
 * dropped. Every stored time is UTC with a Z (schema.ts, time.ts), so two
 * keys compare as text exactly as their instants compare: '.500Z' is later
 * than 'Z' of the same second, which the text itself sorts before it.
 */
export function instantKey(ts: string): string {
  // A caller writes as many digits as it likes: the zeros are read once (card GV66).
  return ts.slice(0, 19) + withoutEnd(ts.slice(19).replace(/Z$/, ""), "0").replace(/^\./, "");
}

/**
 * instantKey in SQL, the same on both backends, over a column. A time with no
 * fraction is 20 characters, its key the first 19 (card GV59d1: the fetch asks
 * this twice of every item its question matches).
 */
export const instantKeySql = (x: string) =>
  `CASE length(${x}) WHEN 20 THEN substr(${x}, 1, 19) ELSE substr(${x}, 1, 19) || ltrim(rtrim(rtrim(substr(${x}, 20), 'Z'), '0'), '.') END`;

/** The times a fetch judges liveness at: the read's access time and its validity time. */
export interface FetchTimes {
  at: string;
  validAt: string;
}

/** What a fetch keeps out of the items it offers (plane/hits.ts heldFromFetch). */
export interface FetchFilter {
  /** Common tables the condition reads, to follow WITH, and their parameters. */
  with: { sql: string; params: readonly Param[] };
  /** A condition on the row `i`: an AND to follow a WHERE, with no parameter. */
  only: string;
}

/** One row of the fetch: an offer, with what a caller needs to judge a rule's ttl (card GV7). */
export interface FetchedRow extends Fetched {
  scope: string;
  class: string;
  /**
   * The item by what the read filter and the rank read of one in a scope its
   * reader may read (card GV59d1): its columns, its own ttl and its
   * confidence. It holds no content, no grants and no lineage; an item shown
   * is read whole first.
   */
  item: MemoryItem;
}

/**
 * An item's own ttl from the two columns the projection keeps of it: the
 * whole seconds from valid_from to ttl_expires, which events.ts wrote as
 * addSeconds(valid_from, ttl), so the fractions are alike. Null for no ttl,
 * and for one past any writable instant, which never runs out either way
 * (policy/retention.ts itemExpiry).
 */
export function ownTtl(validFrom: string, ttlExpires: string | null): number | null {
  if (ttlExpires === null) return null;
  const second = (ts: string) => Date.parse(`${ts.slice(0, 19)}Z`);
  return (second(ttlExpires) - second(validFrom)) / 1000;
}

/**
 * fetchIndexed's statement and parameters (card GV21: a guard prefetches the
 * first fetch from its last partitions); undefined when it asks nothing.
 */
export function fetchStatement(
  db: Pick<Db, "dialect">,
  partitions: readonly string[],
  terms: readonly string[],
  limit: number,
  times: FetchTimes,
  filter?: FetchFilter,
): { sql: string; params: Param[] } | undefined {
  if (partitions.length === 0 || terms.length === 0) return undefined;
  const postings = partitions.flatMap((p) => terms.map((t) => postingOf(p, t)));
  const at = instantKey(times.at);
  const validAt = instantKey(times.validAt);
  const only = filter?.only ?? "";
  const first = filter === undefined ? "" : `WITH ${filter.with.sql} `;
  const given = filter?.with.params ?? [];
  if (db.dialect === "postgres") {
    const c = (x: string) => `(${instantKeySql(x)}) COLLATE "C"`;
    // Each posting a lateral seek of the posting table's key, and each item's
    // columns a seek of the items' key, kept apart by OFFSET 0, so both are
    // planned as seeks whatever the statistics say.
    return {
      sql: `${first}SELECT t.item_id, t.hits, t.live, t.valid_from, t.scope, t.class, c.owner, c.status, c.valid_to, c.ttl_expires, c.sensitivity, c.category, c.confidence FROM (
           SELECT h.item_id, h.hits, i.live, i.valid_from, i.scope, i.class, i.from_key FROM (
             SELECT p.item_id, count(*) AS hits FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS q(value)
             CROSS JOIN LATERAL (SELECT item_id FROM item_text WHERE posting = q.value COLLATE "C" OFFSET 0) p
             GROUP BY p.item_id) h
           CROSS JOIN LATERAL (SELECT CASE WHEN status = 'active'
               AND (ttl_expires IS NULL OR ${c("ttl_expires")} > CAST(? AS text) COLLATE "C")
               AND ${c("valid_from")} <= CAST(? AS text) COLLATE "C"
               AND (valid_to IS NULL OR ${c("valid_to")} > CAST(? AS text) COLLATE "C")
               THEN 1 ELSE 0 END AS live, valid_from, ${instantKeySql("valid_from")} AS from_key, scope, class
             FROM items i WHERE i.id = h.item_id${only} OFFSET 0) i
           ORDER BY i.live DESC, h.hits DESC, i.from_key COLLATE "C" DESC, h.item_id LIMIT ?) t
           CROSS JOIN LATERAL (SELECT owner, status, valid_to, ttl_expires, sensitivity, category, ${storedNumber(db, "body", "confidence")} AS confidence
             FROM items WHERE id = t.item_id OFFSET 0) c
           ORDER BY t.live DESC, t.hits DESC, t.from_key COLLATE "C" DESC, t.item_id`,
      params: [...given, JSON.stringify(postings), at, validAt, validAt, limit],
    };
  }
  // The postings give row numbers, grouped before any item is looked up; the
  // CROSS JOINs keep that order.
  return {
    sql: `${first}SELECT i.id AS item_id, h.hits, i.valid_from, i.scope, i.class, i.owner, i.status, i.valid_to, i.ttl_expires, i.sensitivity, i.category, ${storedNumber(db, "i.body", "confidence")} AS confidence, ${instantKeySql("i.valid_from")} AS from_key,
           CASE WHEN i.status = 'active'
             AND (i.ttl_expires IS NULL OR ${instantKeySql("i.ttl_expires")} > ?)
             AND ${instantKeySql("i.valid_from")} <= ?
             AND (i.valid_to IS NULL OR ${instantKeySql("i.valid_to")} > ?)
             THEN 1 ELSE 0 END AS live
         FROM (SELECT item_text.rowid AS n, count(*) AS hits FROM json_each(?) AS q
           JOIN item_text ON item_text MATCH q.value GROUP BY item_text.rowid) h
         CROSS JOIN item_text_rows r ON r.n = h.n CROSS JOIN items i ON i.id = r.item_id${only}
         ORDER BY live DESC, h.hits DESC, from_key DESC, i.id LIMIT ?`,
    params: [...given, at, validAt, validAt, JSON.stringify(postings.map(ftsString)), limit],
  };
}

/**
 * The fetch: the items of `partitions` (partitionOf) holding at least one of
 * `terms`, each with how many distinct terms it holds and whether it is live
 * at `times` by its own columns (status, its own ttl's expiry, its validity
 * window), in fetchOrder, at most `limit`. A rule's ttl (the policy's
 * retention, which depends on the scope's level and the class) is not a
 * column: the caller judges it from the row's scope, class and valid_from
 * (plane/read.ts indexCandidates). Only the postings of those partitions are
 * read, and each item's columns by its key; `only` keeps some of them out, in
 * the statement (what a withhold keeps from the asker). Card GV59d1: with what the read
 * filter and the rank read of an item, so no body leaves the database; the
 * confidence, which is no column, is the text the stored body holds, so it
 * parses to the number the body does (db/stored-json.ts, whatever else the
 * body holds; on Postgres taken only of the rows within `limit`).
 */
export function fetchIndexed(
  db: Db,
  partitions: readonly string[],
  terms: readonly string[],
  limit: number,
  times: FetchTimes,
  only?: FetchFilter,
): FetchedRow[] {
  const statement = fetchStatement(db, partitions, terms, limit, times, only);
  if (statement === undefined) return [];
  return db
    .prepare(statement.sql)
    .all(...statement.params)
    .map((r) => {
      const id = String(r.item_id);
      const valid_from = String(r.valid_from);
      const scope = String(r.scope);
      const cls = String(r.class);
      return {
        id,
        hits: Number(r.hits),
        live: Number(r.live) === 1 || r.live === true,
        valid_from,
        scope,
        class: cls,
        item: {
          id,
          scope,
          owner: String(r.owner),
          class: cls,
          status: String(r.status),
          ...(r.sensitivity === null || r.sensitivity === undefined
            ? {}
            : { sensitivity: String(r.sensitivity) }),
          ...(r.category === null || r.category === undefined
            ? {}
            : { category: String(r.category) }),
          confidence: numberOf(r.confidence),
          valid_from,
          valid_to: textOrNull(r.valid_to),
          ttl: ownTtl(valid_from, textOrNull(r.ttl_expires)),
        } as unknown as MemoryItem,
      };
    });
}

const textOrNull = (v: unknown): string | null =>
  v === null || v === undefined ? null : String(v);

/** sealedIn's statement (card GV21: a guard prefetches it). */
export const sealedSql = (n: number): string =>
  `SELECT item_id FROM item_text_rows WHERE sealed = 1 AND scope IN (${marks(n)})`;

/** The items of `scopes` whose stored content is sealed, so the index holds no word of them. */
export function sealedIn(db: Db, scopes: readonly string[]): string[] {
  if (scopes.length === 0) return [];
  return db
    .prepare(sealedSql(scopes.length))
    .all(...scopes)
    .map((r) => String(r.item_id));
}

/** Rows a fill or a check reads at a time. */
const BATCH = 500;

/**
 * Migration 16's fill (card GV5): one row per projected item, from the items
 * as stored, a batch at a time. Migration 21 (card GV10) empties the index
 * and runs it again, so every posting is in its item's partition of scope,
 * class and stated label.
 */
export function fillTextIndex(db: Db): void {
  const page = db.prepare(`SELECT id, body FROM items WHERE id > ? ORDER BY id LIMIT ${BATCH}`);
  for (let after = ""; ; ) {
    const rows = page.all(after);
    const items = rows.map((r) => JSON.parse(String(r.body)) as MemoryItem);
    // One item's postings at a time, so those of a whole batch are not held at once (card GV59d6's review).
    if (db.dialect === "postgres")
      insertBatch(
        db,
        (function* () {
          for (const i of items) yield indexed(i);
        })(),
      );
    else for (const i of items) indexVersion(db, undefined, i);
    if (rows.length < BATCH) break;
    after = String(rows[rows.length - 1]?.id);
  }
}

/**
 * The most bytes of postings one statement of a fill carries to Postgres
 * (card GV67's review). A batch closed by its number of items alone failed on
 * wordy ones: past the statement's 30 seconds, past jsonb's 256 MB, or past
 * the longest string; and since it failed at every open, the log could never
 * be opened again.
 */
export const FILL_BYTES = 4_000_000;

/** An item's row of the text index, and its postings. */
interface Indexed {
  id: string;
  scope: string;
  sealed: number;
  postings: string[];
}

const indexed = (i: MemoryItem): Indexed => {
  const sealed = isSealedContent(i.content);
  return {
    ...{ id: i.id, scope: i.scope, sealed: sealed ? 1 : 0 },
    postings: sealed ? [] : postingsOf(i, i.content),
  };
};

/**
 * The rows and postings indexVersion writes for new items, in as few
 * statements as FILL_BYTES allows (card GV67): on Postgres each statement is
 * an exchange with the server, and a log's first build made two of them an
 * item. The bytes are counted before any string is built. An item over the
 * limit by itself is written alone, as every item was. An id or a scope
 * holding a surrogate with no pair is sent as the parameter of a statement of
 * its own would store it, U+FFFD for it, which jsonb refuses (card GV59d6).
 */
function insertBatch(db: Db, items: Iterable<Indexed>): void {
  let rows: Omit<Indexed, "postings">[] = [];
  let postings: Pick<Indexed, "id" | "postings">[] = [];
  let bytes = 0;
  const flush = () => {
    if (rows.length > 0)
      db.prepare(
        `INSERT INTO item_text_rows (item_id, scope, sealed)
         SELECT t.r ->> 'id', t.r ->> 'scope', CAST(t.r ->> 'sealed' AS integer)
         FROM jsonb_array_elements(CAST(? AS text)::jsonb) AS t(r)`,
      ).run(JSON.stringify(rows));
    if (postings.length > 0)
      db.prepare(
        `INSERT INTO item_text (posting, item_id)
         SELECT p.value, t.r ->> 'id' FROM jsonb_array_elements(CAST(? AS text)::jsonb) AS t(r)
         CROSS JOIN LATERAL jsonb_array_elements_text(t.r -> 'postings') AS p(value)`,
      ).run(JSON.stringify(postings));
    rows = [];
    postings = [];
    bytes = 0;
    settle(db);
  };
  for (const i of items) {
    const id = i.id.toWellFormed();
    // Each posting with its quotes and comma.
    const size = i.postings.reduce((n, p) => n + Buffer.byteLength(p, "utf8") + 3, 0);
    if (size > FILL_BYTES) {
      insertRow(db, i);
      settle(db);
      continue;
    }
    if (bytes + size > FILL_BYTES || rows.length >= FILL_ROWS) flush();
    rows.push({ id, scope: i.scope.toWellFormed(), sealed: i.sealed });
    if (i.postings.length > 0) postings.push({ id, postings: i.postings });
    bytes += size;
  }
  if (rows.length > 0) flush();
}

/** The most items one statement of a fill carries: a batch's, where items are read a batch at a time. */
const FILL_ROWS = 500;

/** One item's row and postings, new, on Postgres. */
function insertRow(db: Db, i: Indexed): void {
  db.prepare("INSERT INTO item_text_rows (item_id, scope, sealed) VALUES (?, ?, ?)").run(
    i.id,
    i.scope,
    i.sealed,
  );
  if (i.postings.length > 0)
    db.prepare(
      `INSERT INTO item_text (posting, item_id)
       SELECT t.value, CAST(? AS text) FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value)`,
    ).run(i.id, JSON.stringify(i.postings));
}

/**
 * indexVersion and unindex for many items at once, on Postgres (card GV59d6,
 * a replay's rows): each item as the index holds it (`before`) and as it is to
 * hold it (`after`), undefined for not at all. The rows and postings after it
 * are those the two leave one by one.
 */
export function reindex(
  db: Db,
  changes: readonly { before: MemoryItem | undefined; after: MemoryItem | undefined }[],
): void {
  const moved = changes.filter(
    ({ before, after }) => before === undefined || after === undefined || !sameWords(before, after),
  );
  const gone = moved.flatMap(({ before }) => (before === undefined ? [] : [before.id]));
  for (let at = 0; at < gone.length; at += FILL_ROWS) {
    const some = gone.slice(at, at + FILL_ROWS);
    db.prepare(`DELETE FROM item_text WHERE item_id IN (${marks(some.length)})`).run(...some);
    db.prepare(`DELETE FROM item_text_rows WHERE item_id IN (${marks(some.length)})`).run(...some);
  }
  insertBatch(
    db,
    (function* () {
      for (const { after } of moved) if (after !== undefined) yield indexed(after);
    })(),
  );
}
/**
 * Whether the index is behind the projection (card GV67): the first or the
 * last projected item by id has no row. Two seeks a side of two keys, so an
 * opener may ask it at every open, whatever the log's size; an item missing
 * between them is engram doctor's to find (textIndexState), and engram log
 * rebuild's to repair. This version's appendEvent keeps the two together in
 * one transaction, so a log is behind when it was changed outside an Engram,
 * restored without its index, or written by an older Engram that keeps none.
 */
const behind = (db: Db): boolean =>
  db
    .prepare(
      `SELECT e.id FROM (SELECT min(id) AS id FROM items UNION ALL SELECT max(id) AS id FROM items) e
       WHERE e.id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM item_text_rows r WHERE r.item_id = e.id)`,
    )
    .get() !== undefined;

/**
 * Card GV67: an index behind the projection made again whole from the
 * projected items, once, as migration 21 made it, under the log's lock (where
 * it is asked again, since another process may have made it meanwhile). True
 * when it was. The shared opener calls it for a workspace whose guards search
 * the index (packages/server openWorkspace), which is what a user of a log
 * would otherwise have to know to do.
 */
export function catchUpTextIndex(db: Db): boolean {
  if (!behind(db)) return false;
  return db.transaction(() => {
    if (!behind(db)) return false;
    clearTextIndex(db);
    fillTextIndex(db);
    return true;
  });
}

/** Whether the tokeniser's sigma fold (card GV19) can change the words of `content`: it holds a sigma after decomposition. */
const holdsSigma = (content: unknown): boolean =>
  /[Σς]/u.test(contentText(content).normalize("NFKD"));

/**
 * Migration 20's fill (card GV19, card GV52's row 40): the items whose words
 * the final sigma's fold changes, re-indexed under the tokeniser as it now
 * stands, a batch at a time. Only an item in the clear whose content holds a
 * sigma can index another word, so every other row is left as it is; its row
 * keeps its number, so the projection rebuilt later agrees with it.
 */
export function reindexSigma(db: Db): void {
  const page = db.prepare(`SELECT id, body FROM items WHERE id > ? ORDER BY id LIMIT ${BATCH}`);
  for (let after = ""; ; ) {
    const rows = page.all(after);
    for (const r of rows) {
      const it = JSON.parse(String(r.body)) as MemoryItem;
      if (isSealedContent(it.content) || !holdsSigma(it.content)) continue;
      const postings = postingsOf(it, it.content);
      if (db.dialect === "postgres") {
        db.prepare("DELETE FROM item_text WHERE item_id = ?").run(it.id);
        if (postings.length > 0)
          db.prepare(
            `INSERT INTO item_text (posting, item_id)
             SELECT t.value, CAST(? AS text) FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value)`,
          ).run(it.id, JSON.stringify(postings));
        continue;
      }
      const row = db.prepare("SELECT n FROM item_text_rows WHERE item_id = ?").get(it.id);
      if (row === undefined) continue;
      const n = Number(row.n);
      db.prepare("DELETE FROM item_text WHERE rowid = ?").run(n);
      db.prepare("INSERT INTO item_text (rowid, terms) VALUES (?, ?)").run(n, postings.join(" "));
    }
    if (rows.length < BATCH) break;
    after = String(rows[rows.length - 1]?.id);
  }
}

/** One row of the text index as a projection snapshot keeps it (card GV19): its number on SQLite, its item, scope and sealed flag. */
export interface TextRow {
  n: number | null;
  item_id: string;
  scope: string;
  sealed: number;
}

/** The text index's rows, by item id, as a snapshot keeps them (card GV19); the postings are the items' words, made again at load. */
export function textRows(db: Db): TextRow[] {
  return db
    .prepare(
      db.dialect === "sqlite"
        ? "SELECT n, item_id, scope, sealed FROM item_text_rows ORDER BY item_id"
        : "SELECT item_id, scope, sealed FROM item_text_rows ORDER BY item_id",
    )
    .all()
    .map((r) => ({
      n: r.n === undefined || r.n === null ? null : Number(r.n),
      item_id: String(r.item_id),
      scope: String(r.scope),
      sealed: Number(r.sealed),
    }));
}

/**
 * Puts text index rows back, each with its item's postings made from the item
 * as stored (`items`, the projection's bodies), in the caller's transaction
 * (card GV19's load): each row as it was, under its number on SQLite, and no
 * word for a sealed one, so the index equals the one appendEvent kept. On
 * Postgres many at a time (card GV59d6).
 */
export function restoreTextRows(
  db: Db,
  rows: readonly TextRow[],
  items: ReadonlyMap<string, MemoryItem>,
): void {
  const words = (row: TextRow) => {
    const item = items.get(row.item_id);
    return row.sealed === 1 || item === undefined ? [] : postingsOf(item, item.content);
  };
  if (db.dialect === "postgres") {
    insertBatch(
      db,
      (function* () {
        for (const r of rows)
          yield { id: r.item_id, scope: r.scope, sealed: r.sealed, postings: words(r) };
      })(),
    );
    return;
  }
  const put = db.prepare(
    "INSERT INTO item_text_rows (n, item_id, scope, sealed) VALUES (?, ?, ?, ?)",
  );
  const index = db.prepare("INSERT INTO item_text (rowid, terms) VALUES (?, ?)");
  for (const r of rows) {
    put.run(r.n, r.item_id, r.scope, r.sealed);
    if (r.sealed !== 1) index.run(r.n, words(r).join(" "));
  }
}

/** What engram doctor reports of the index (card GV5). */
export interface TextIndexState {
  /** Whether the log holds the index's tables (migration 16). */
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
