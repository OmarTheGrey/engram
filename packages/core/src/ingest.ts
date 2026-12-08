// What ingestion decides (card TW21, ADR 0063 decision 4): whether a record a
// reader read from a person's own agent sessions or exports is the person's
// own typed words, that a staged row's content is, character for character,
// the text of the record it names, the key that tells two staged rows apart,
// and the provenance reference every staged row carries. Pure: no file, no
// clock, no model. The readers in packages/ingest parse who wrote each record
// (a reader knows its format); the decision that a record is the owner's is
// made here, against the owner's identity (rule 1 of AGENTS.md, rule 5 of the
// twin plan).
//
// Authorship (ADR 0063, decision 4): only a record the person typed may be
// staged as the person's own words, at kind `import`. A record an agent
// wrote, a tool's output, a vendor's system prompt, an instruction file, a
// compaction summary, a command's output and any text a harness injected
// into a user turn are not the person's, whatever role the source gave them.
// A record whose author the source names (an address, a member id) is the
// person's only when that id is one of the person's; a record of a source
// with one human party (an agent session, a personal chat export) names
// none, and the person running the ingest is that party.
//
// The screen (card TW21's review, finding 4): every row a stage would write
// is run through the content guards' own rules (policy/secrets.ts), the
// secrets and the personal-data tables, whatever the policy's guards say,
// since a staged row exists to become shareable and its cache lies outside
// the log's crypto-shredding. A row with any match is not staged at all.
//
// The span check (ADR 0063, decision 4): a row's content equals the text of
// the cached record at the span, code unit for code unit, with no
// normalisation of any kind. A span is a half-open range of UTF-16 code
// units, as JavaScript strings index; one that splits a surrogate pair, runs
// past the text or is empty is refused. Card TW25 calls it on every verbatim
// span an injected model selects.
import { createHash } from "node:crypto";
import { basename, dirname, join } from "node:path";
import { contentHash, strictContentHash } from "./content-hash.ts";
import { DEFAULT_NEAR_DUPLICATE_THRESHOLD, findNearDuplicates } from "./lint/near-duplicate.ts";
import { leastTrusted } from "./policy/promotion.ts";
import { GuardFailure, SCAN_LIMIT, scan } from "./policy/secrets.ts";
import type { MemoryItem } from "./schema.ts";
import { checkProfileFact, type Facet, type ProfileFact } from "./twin/facets.ts";

/** Who a reader says wrote a record. */
export const AUTHOR_ROLES = ["person", "agent", "tool", "system"] as const;
export type AuthorRole = (typeof AUTHOR_ROLES)[number];

/** A record's author, as a reader parsed it from its source. */
export interface RecordAuthor {
  /**
   * person: a human's turn; agent: a model's reply, reasoning or tool call;
   * tool: a tool's result; system: a vendor's or harness's own text (system
   * prompts, instruction files, summaries, markers).
   */
  role: AuthorRole;
  /**
   * The author's id in the source (an address, a member id), or null for the
   * one human party of a single-user source (an agent session, a personal
   * chat export), who is the person running the ingest.
   */
  id: string | null;
  /**
   * True only for text the human typed into the turn: false for anything a
   * harness put into a human's turn (expanded commands, reminders, injected
   * context, a command's output, pasted attachments, a compaction summary).
   */
  typed: boolean;
}

/** The ids by which a source may name the person (addresses, member ids); empty for single-user sources. */
export interface OwnerIdentity {
  ids: readonly string[];
}

/** Why a record is, or is not, the person's own words. */
export const AUTHORSHIP = ["own", "not-typed", "other-person", "agent", "tool", "system"] as const;
export type Authorship = (typeof AUTHORSHIP)[number];

/**
 * Whether a record with `author` is the owner's own typed words (`own`),
 * else why not: a human's turn the human did not type (`not-typed`), another
 * human's (`other-person`, an id that is not one of the owner's), or the
 * role's own name. Ids are compared exactly; a source that names its human
 * parties must name the owner by one of `identity.ids`.
 */
export function authorship(author: RecordAuthor, identity: OwnerIdentity): Authorship {
  if (author.role !== "person") return author.role;
  if (author.id !== null && !identity.ids.includes(author.id)) return "other-person";
  return author.typed ? "own" : "not-typed";
}

/** Whether a record with `author` may be staged as the owner's own words. */
export const isOwnRecord = (author: RecordAuthor, identity: OwnerIdentity): boolean =>
  authorship(author, identity) === "own";

/**
 * The kind a record is staged as (card TW23), or undefined when it is not
 * staged: the owner's own typed words are `import`; another named person's
 * typed words are `external`, and only when the stage asks for others'
 * (`others`); nothing else is ever staged.
 */
export function ingestKind(
  author: RecordAuthor,
  identity: OwnerIdentity,
  others?: "external",
): "import" | "external" | undefined {
  const whose = authorship(author, identity);
  if (whose === "own") return "import";
  if (whose === "other-person" && author.typed && others === "external") return "external";
  return undefined;
}

/** A half-open range of UTF-16 code units in a record's text. */
export interface Span {
  start: number;
  end: number;
}

/** A record as the span check reads it: its text and that text's sha256 (hex). */
export interface SpanSource {
  text: string;
  text_sha256: string;
}

export type SpanCheck = { ok: true } | { ok: false; reason: string };

/** The sha256 (hex) of a text's UTF-8 bytes, as a cached record's `text_sha256` holds it. */
export const textSha256 = (text: string): string =>
  createHash("sha256").update(text, "utf8").digest("hex");

const isHigh = (c: number) => c >= 0xd800 && c <= 0xdbff;
const isLow = (c: number) => c >= 0xdc00 && c <= 0xdfff;

/**
 * Whether `content` is the text of `source` at `span` (the whole text when
 * no span is given), code unit for code unit: the source's text must still
 * hash to its recorded sha256 (a cached record edited after it was cached
 * fails), the span must lie inside the text, be non-empty and not split a
 * surrogate pair, and the content must equal the slice exactly. No case,
 * whitespace or Unicode normalisation is applied (ADR 0063, decision 4: "so
 * the model cannot have changed a character").
 */
export function checkSpan(content: string, source: SpanSource, span?: Span): SpanCheck {
  if (textSha256(source.text) !== source.text_sha256)
    return { ok: false, reason: "the source record's text does not match its recorded sha256" };
  const { start, end } = span ?? { start: 0, end: source.text.length };
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > source.text.length)
    return {
      ok: false,
      reason: `the span ${start}-${end} lies outside the record's ${source.text.length} code units`,
    };
  if (end <= start) return { ok: false, reason: `the span ${start}-${end} is empty` };
  const at = (i: number) => source.text.charCodeAt(i);
  if (start > 0 && isLow(at(start)) && isHigh(at(start - 1)))
    return { ok: false, reason: `the span starts at ${start}, inside a surrogate pair` };
  if (end < source.text.length && isLow(at(end)) && isHigh(at(end - 1)))
    return { ok: false, reason: `the span ends at ${end}, inside a surrogate pair` };
  const slice = source.text.slice(start, end);
  if (content !== slice) {
    const n = Math.min(content.length, slice.length);
    let i = 0;
    while (i < n && content.charCodeAt(i) === slice.charCodeAt(i)) i++;
    return {
      ok: false,
      reason:
        content.length === slice.length || i < n
          ? `the content differs from the source at code unit ${i} of the span`
          : `the content is ${content.length} code units and the span ${slice.length}`,
    };
  }
  return { ok: true };
}

/**
 * The key two staged rows share when they say the same thing: the plane's
 * normalised content hash (content-hash.ts), so a prompt typed twice, or
 * typed again in another case or spacing, is staged once.
 */
export const dedupKey = (text: string): string => contentHash(text);

/** The prefix of every staged row's provenance reference. */
export const INGEST_REF_PREFIX = "ingest:";

/** Where a staged row came from: the batch, the reader, the source's sha256 and the record's place in it. */
export interface IngestRef {
  /** The ingest run that staged it (card TW24 filters on it). */
  batch: string;
  /** The reader's name: claude-code, codex, pi, chatgpt-export, claude-export. */
  source: string;
  /** The sha256 (hex, lower case) of the source file's bytes as read. */
  sha256: string;
  /** The record's place in the source, in the reader's own form (a line, an entry, a message). */
  locator: string;
}

const SEGMENT = /^[A-Za-z0-9._-]+$/;
const HEX64 = /^[0-9a-f]{64}$/;

/**
 * The provenance reference of a staged row:
 * `ingest:<batch>/<source>/sha256:<hex>#<locator>`. The batch and source are
 * plain segments (letters, digits, `.`, `_`, `-`); the locator is any
 * non-empty text without a line break. Refused (an Error naming the part)
 * otherwise, so `parseIngestRef` reads back exactly what was written.
 */
export function ingestRef(ref: IngestRef): string {
  if (!SEGMENT.test(ref.batch)) throw new Error(`ingest batch ${ref.batch} is not a plain segment`);
  if (!SEGMENT.test(ref.source))
    throw new Error(`ingest source ${ref.source} is not a plain segment`);
  if (!HEX64.test(ref.sha256)) throw new Error(`ingest sha256 ${ref.sha256} is not 64 hex digits`);
  if (ref.locator === "" || /[\r\n]/.test(ref.locator))
    throw new Error("an ingest locator is non-empty text on one line");
  return `${INGEST_REF_PREFIX}${ref.batch}/${ref.source}/sha256:${ref.sha256}#${ref.locator}`;
}

/** The parts of a staged row's provenance reference, or undefined for any other reference. */
export function parseIngestRef(ref: string): IngestRef | undefined {
  const m = /^ingest:([A-Za-z0-9._-]+)\/([A-Za-z0-9._-]+)\/sha256:([0-9a-f]{64})#([^\r\n]+)$/.exec(
    ref,
  );
  if (m === null) return undefined;
  return {
    batch: m[1] as string,
    source: m[2] as string,
    sha256: m[3] as string,
    locator: m[4] as string,
  };
}

/**
 * The folder in a workspace's `.engram` folder that holds every person's
 * source cache (packages/ingest/src/cache.ts), each in `personFolder(id)`;
 * the offboarding deletes the person's (packages/server/src/erase.ts).
 */
export const INGEST_FOLDER = "ingest";

/**
 * A workspace's `.engram` folder (card E8.20, finding E8.20-3; moved here
 * from packages/cli/src/secret-places.ts by card TW21 so the server's
 * erasure finds the same folder): the SQLite log's folder when that folder
 * is named `.engram`, else `<home>/.engram`; never the log's folder as such
 * (a log at `<home>/engram.db` makes no tool folder of the home). A path
 * rule only: nothing is read or made.
 */
export function workspaceDotEngram(log: string | undefined, home: string): string {
  if (log !== undefined && basename(dirname(log)) === ".engram") return dirname(log);
  return join(home, ".engram");
}

/** The folder of every person's source cache in a workspace: `<.engram>/ingest`. */
export const ingestRoot = (log: string | undefined, home: string): string =>
  join(workspaceDotEngram(log, home), INGEST_FOLDER);

/** Windows' reserved device names, which no folder may take whatever its extension. */
const RESERVED = /^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(\..*)?$/i;

/**
 * The folder name a person's source cache takes under `.engram/ingest/`:
 * the person's id with every character outside `a-z`, `0-9`, `.`, `_` and
 * `-` written as `%` and its UTF-8 bytes in upper-case hex, so the name is
 * one path segment on every file system, two ids never share one (upper
 * case is escaped, so a file system that ignores case cannot merge them),
 * and the name reads back to the id. A leading or trailing `.` and a
 * Windows device name have their first character escaped too.
 */
export function personFolder(person: string): string {
  if (person === "") throw new Error("a person's cache folder needs the person's id");
  const escaped = (ch: string) =>
    [...Buffer.from(ch, "utf8")]
      .map((b) => `%${b.toString(16).toUpperCase().padStart(2, "0")}`)
      .join("");
  let name = [...person].map((ch) => (/^[a-z0-9._-]$/.test(ch) ? ch : escaped(ch))).join("");
  if (name.startsWith(".") || RESERVED.test(name))
    name = `${escaped(name[0] as string)}${name.slice(1)}`;
  if (name.endsWith(".")) name = `${name.slice(0, -1)}%2E`;
  return name;
}

/** What the screen found in a row a stage would write: nothing, or the rules that matched, by kind. */
export type Screened = { ok: true } | { ok: false; kinds: string[] };

/**
 * Runs every secret and personal-data rule of the content guards
 * (`policy/secrets.ts`, the table the gate uses) over `text`, whatever a
 * policy turns on, and names the kinds that matched, never the values: a
 * stage skips such a row before anything is written or cached (card TW21's
 * review, finding 4). Text longer than the guards' scan limit, and a rule
 * that fails, count as matches (`screen/too-long`, `screen/<kind> failed`):
 * the screen fails closed. Rows are skipped rather than pseudonymised, so a
 * staged row stays the person's words verbatim, which the span check needs.
 */
export function screenStaged(text: string): Screened {
  if (Buffer.byteLength(text, "utf8") > SCAN_LIMIT)
    return { ok: false, kinds: ["screen/too-long"] };
  try {
    const kinds = [...new Set(scan(text, new Set(["secrets", "pii"])).map((f) => f.kind))].sort();
    return kinds.length === 0 ? { ok: true } : { ok: false, kinds };
  } catch (e) {
    return {
      ok: false,
      kinds: [e instanceof GuardFailure ? `screen/${e.kind} failed` : "screen/failed"],
    };
  }
}

// The commit statistic (card TW23, ADR 0063 decision 4, the `tool` row): a
// deterministic count over the person's own commits, stated as one sentence,
// so the `tool` row's content is reproducible from the records and decided
// here. A commit counts once for each folder it touches: a changed file's
// folder, cut to its first EXPERTISE_PATH_DEPTH segments (the repository's
// root for a file at the top); its period is the calendar year of its author
// date, in UTC. A count under EXPERTISE_MIN_COMMITS states nothing: one or
// two commits in a folder are not evidence of expertise. The wording and the
// periods are the decision entry of 2026-12-07 (card TW23).

/** How many leading segments of a changed file's folder name the counted path. */
export const EXPERTISE_PATH_DEPTH = 4;
/** The fewest commits in one path and period that are stated. */
export const EXPERTISE_MIN_COMMITS = 3;

/** One of the person's commits, as the statistic reads it: no message, no content. */
export interface CommitTouch {
  /** The commit's id. */
  hash: string;
  /** Its author date, ISO 8601. */
  ts: string;
  /** The paths it changed, relative to the repository's root, with `/` between segments. */
  files: readonly string[];
}

/** The person's commits touching one path in one period. */
export interface PathPeriodCount {
  /** A folder relative to the repository's root, or `.` for the root. */
  path: string;
  /** A calendar year, UTC. */
  period: string;
  commits: number;
}

/** The counted path of a changed file: its folder, cut to EXPERTISE_PATH_DEPTH segments. */
export function commitPath(file: string): string {
  const parts = file
    .replaceAll("\\", "/")
    .split("/")
    .filter((s) => s !== "" && s !== ".");
  const folder = parts.slice(0, -1).slice(0, EXPERTISE_PATH_DEPTH);
  return folder.length === 0 ? "." : folder.join("/");
}

/** The period of an author date: its calendar year in UTC; refused when it is not a time. */
export function commitPeriod(ts: string): string {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) throw new Error(`a commit's date ${ts} is not a time`);
  return String(d.getUTCFullYear());
}

/**
 * The counts of `commits` per path and period, each commit once per path,
 * at least EXPERTISE_MIN_COMMITS each, ordered by period, then path. The
 * same commits give the same counts, whatever their order.
 */
export function commitCounts(commits: readonly CommitTouch[]): PathPeriodCount[] {
  const seen = new Map<string, Set<string>>();
  for (const c of commits) {
    const period = commitPeriod(c.ts);
    for (const path of new Set(c.files.map(commitPath))) {
      const key = `${period}\u0000${path}`;
      const hashes = seen.get(key) ?? new Set<string>();
      hashes.add(c.hash);
      seen.set(key, hashes);
    }
  }
  return [...seen.entries()]
    .map(([key, hashes]) => {
      const [period, path] = key.split("\u0000") as [string, string];
      return { path, period, commits: hashes.size };
    })
    .filter((c) => c.commits >= EXPERTISE_MIN_COMMITS)
    .sort((a, b) =>
      a.period !== b.period ? (a.period < b.period ? -1 : 1) : a.path < b.path ? -1 : 1,
    );
}

/**
 * A trailer line as git reads one (`git interpret-trailers`): a token of
 * letters, digits and hyphens, optional spaces or tabs, then the `:` separator.
 */
const TRAILER = /^[A-Za-z0-9-]+[ \t]*:/;

/**
 * A commit message without its trailers (the review fix pass of card TW23,
 * finding 1): when the last paragraph, not the subject, is made only of
 * trailer lines (each `Token: value`, a value folded onto lines that start
 * with a space or tab), it is dropped, since its lines name third parties
 * (Co-authored-by, Reviewed-by, Signed-off-by) with their addresses, which
 * core's secret screen lets through on purpose (E2.9-8). A last paragraph
 * holding any other line is the person's prose and kept, as git keeps it.
 * The result is trimmed; a message with no trailer block is returned trimmed
 * and otherwise as given.
 */
export function commitMessageBody(message: string): string {
  const text = message.trim();
  const lines = text.split(/\r?\n/);
  let start = lines.length;
  while (start > 0 && (lines[start - 1] as string).trim() !== "") start--;
  // A single paragraph is the subject: never a trailer block.
  if (start === 0) return text;
  const block = lines.slice(start);
  const trailers =
    TRAILER.test(block[0] as string) && block.every((l) => TRAILER.test(l) || /^[ \t]/.test(l));
  return trailers ? lines.slice(0, start).join("\n").trim() : text;
}

/** The sentence a count is staged as: its numbers and nothing else, the repository by its folder's name. */
export function commitStatement(count: PathPeriodCount, repository: string): string {
  const where = count.path === "." ? "the repository's root" : count.path;
  const commits = count.commits === 1 ? "1 commit" : `${count.commits} commits`;
  return `Authored ${commits} touching ${where} in ${count.period}, in the git history of ${repository}.`;
}

/**
 * The folder name that ties a source cache to one event log (card TW21's
 * review, finding 2): a hash of the log's own random id, the one its chain's
 * genesis holds (`readGenesis(db).log`, card E1.6), so two logs under one
 * home never share a cache, and an offboarding erases only its own log's.
 * A hash, so the folder does not repeat the id a receipt names.
 */
export const ingestLogKey = (logId: string): string => {
  if (logId === "") throw new Error("a cache is tied to a log by the log's id");
  return createHash("sha256").update(`engram.ingest.v1:${logId}`).digest("hex").slice(0, 24);
};

// ---------------------------------------------------------------- extraction
//
// Card TW25 (ADR 0063, decisions 4 and 5): what lands of a candidate an
// injected model extracted from a batch of staged records. The runner calls
// the model (rule 4 keeps it out of core); core decides each candidate here,
// pure. Every span must name a record of the batch, by its index, and lie in
// it (Honcho's source indices, packages/twin-agpl). A candidate must rest on
// at least one record the person wrote, and not on bare acknowledgements
// alone; another party's record may only give context, as the proposal a
// person's "yes" accepts (Honcho's assent rule). A verbatim candidate is one
// span of the person's own record whose text is the candidate's, checked by
// checkSpan, and lands as `import`, its reference naming the span and the
// selecting model (the decision entry of 2026-12-07); a quote the model
// changed lands as nothing. A paraphrase lands as `model`, a guess that stays
// a private candidate until the person confirms it (decision 5).

/** The candidate types an extraction proposes. */
export const EXTRACT_TYPES = [
  "fact",
  "preference",
  "expertise",
  "commitment",
  "style_sample",
] as const;
export type ExtractType = (typeof EXTRACT_TYPES)[number];

/** The facet a keyed candidate of a type is filed under; a type with none takes no key. */
export const EXTRACT_FACET: Readonly<Partial<Record<ExtractType, Facet>>> = {
  preference: "preferences",
  expertise: "expertise",
  commitment: "decisions",
  style_sample: "tone",
};

/** A staged record as extraction reads it: its text and hash, author, time and where it came from. */
export interface ExtractRecord extends SpanSource {
  author: RecordAuthor;
  /** When it was written, when the source says. */
  ts: string | null;
  /** Its place, as a staged row's reference names it (`ingestRef`). */
  ref: IngestRef;
}

/** A span a candidate rests on: a record of the batch by its index, and a range of its text. */
export interface ExtractSpan {
  idx: number;
  start: number;
  end: number;
}

/** A candidate as the model proposes it. */
export interface ExtractCandidate {
  type: ExtractType;
  text: string;
  /** The text is a quote of its one span, not a paraphrase. */
  verbatim: boolean;
  spans: readonly ExtractSpan[];
  /** A profile key (card TW7), for a type with a facet. */
  key?: string;
}

/** What lands of a candidate: an import of the person's words, a model guess, or nothing, and why. */
export type ExtractLanding =
  | {
      land: "import" | "model";
      content: string | ProfileFact;
      /** The provenance reference: the record's, with the span or the indices and the model. */
      ref: string;
      /** When the person wrote the record it rests on, when known. */
      stated_at: string | null;
    }
  | { land: "refused"; reason: string };

const ACKNOWLEDGEMENTS: ReadonlySet<string> = new Set([
  "ok",
  "okay",
  "k",
  "kk",
  "ok thanks",
  "ok thank you",
  "okay thanks",
  "thanks",
  "thank you",
  "thanks a lot",
  "thx",
  "ty",
  "cool",
  "nice",
  "great",
  "got it",
  "noted",
  "understood",
  "alright",
  "all right",
  "👍",
]);

/**
 * Whether a record says nothing but that its writer saw the last turn ("ok",
 * "thanks"): case, punctuation and spacing aside. Honcho counts an answer to
 * a proposal ("yes", "the first one") as assent, and a bare acknowledgement
 * as none.
 */
export function isBareAcknowledgement(text: string): boolean {
  const words = text
    .toLowerCase()
    .replace(/[\p{P}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return ACKNOWLEDGEMENTS.has(words);
}

const refused = (reason: string): ExtractLanding => ({ land: "refused", reason });

/**
 * The latest of some ISO 8601 times, compared as instants (a string sort
 * puts `…00.500Z` before `…00Z`: card TW25's review, finding 4); null when
 * none is known. A time that does not parse is passed over.
 */
export function latestTime(times: readonly (string | null)[]): string | null {
  let best: string | null = null;
  let at = Number.NEGATIVE_INFINITY;
  for (const t of times) {
    if (t === null) continue;
    const ms = Date.parse(t);
    if (Number.isNaN(ms) || ms <= at) continue;
    best = t;
    at = ms;
  }
  return best;
}

/**
 * What lands of `candidate` (see the section's comment), from `records`, the
 * batch it was extracted from, as `identity`'s, the model `model` having
 * selected it. Pure.
 */
export function landExtracted(
  candidate: ExtractCandidate,
  records: readonly ExtractRecord[],
  identity: OwnerIdentity,
  model: string,
): ExtractLanding {
  if (candidate.spans.length === 0) return refused("it lists no message it rests on");
  for (const s of candidate.spans) {
    const record = Number.isInteger(s.idx) ? records[s.idx] : undefined;
    if (record === undefined)
      return refused(
        `it lists message index ${s.idx}, which does not exist (the batch has ${records.length})`,
      );
    const inside = checkSpan(record.text.slice(s.start, s.end), record, s);
    if (!inside.ok) return refused(`message ${s.idx}: ${inside.reason}`);
  }
  const own = candidate.spans.filter((s) =>
    isOwnRecord((records[s.idx] as ExtractRecord).author, identity),
  );
  if (own.length === 0)
    return refused(
      "it rests on no record the person wrote: another party's words are context, never the person's facts",
    );
  if (own.every((s) => isBareAcknowledgement((records[s.idx] as ExtractRecord).text)))
    return refused("it rests only on a bare acknowledgement, which states nothing");
  const facet = EXTRACT_FACET[candidate.type];
  if (candidate.key !== undefined && facet === undefined)
    return refused(`a ${candidate.type} takes no profile key`);
  const content: string | ProfileFact =
    candidate.key === undefined
      ? candidate.text
      : { facet: facet as Facet, key: candidate.key, value: candidate.text };
  if (typeof content !== "string") {
    const fact = checkProfileFact(content);
    if (!fact.ok) return refused(`its profile fact is not valid: ${fact.problem}`);
  }
  const first = records[(own[0] as ExtractSpan).idx] as ExtractRecord;
  if (candidate.verbatim) {
    const s = candidate.spans[0] as ExtractSpan;
    if (candidate.spans.length !== 1 || own.length !== 1)
      return refused("a verbatim quote is one span of one record the person wrote");
    const check = checkSpan(candidate.text, first, s);
    if (!check.ok) return refused(`the span check refused the quote: ${check.reason}`);
    return {
      land: "import",
      content,
      ref: ingestRef({
        ...first.ref,
        locator: `${first.ref.locator}#span=${s.start}-${s.end}#model=${model}`,
      }),
      stated_at: first.ts,
    };
  }
  const indices = [...new Set(candidate.spans.map((s) => s.idx))].sort((a, b) => a - b);
  const last = latestTime(own.map((s) => (records[s.idx] as ExtractRecord).ts));
  return {
    land: "model",
    content,
    ref: ingestRef({
      ...first.ref,
      locator: `${first.ref.locator}#paraphrase=${indices.join(",")}#model=${model}`,
    }),
    stated_at: last ?? null,
  };
}

/**
 * The candidates of one extraction that repeat something, by id: the same
 * content under the strict content hash (whitespace aside), or a near
 * duplicate by the near-duplicate lint's rule (lint/near-duplicate.ts, its
 * default threshold), each naming the item it repeats. What is kept comes
 * first: every item of `existing` (the person's memories already in the log,
 * never named a repeat), then the candidates, the more trusted kind before
 * the less (the person's `import` before a `model` guess, card TW25's review,
 * finding 1), and among one kind in the order given.
 */
export function extractDuplicates(
  candidates: readonly MemoryItem[],
  existing: readonly MemoryItem[] = [],
  threshold: number = DEFAULT_NEAR_DUPLICATE_THRESHOLD,
): Map<string, { of: string; by: "strict" | "near" }> {
  const kindOrder = (a: MemoryItem, b: MemoryItem) => {
    const x = a.provenance.kind;
    const y = b.provenance.kind;
    if (x === y) return 0;
    return leastTrusted([x, y]) === y ? -1 : 1;
  };
  const ranked = [...existing, ...[...candidates].sort(kindOrder)];
  const isExisting = new Set(existing.map((i) => i.id));
  const out = new Map<string, { of: string; by: "strict" | "near" }>();
  const first = new Map<string, string>();
  const kept: MemoryItem[] = [];
  for (const item of ranked) {
    const hash = `${item.class}:${strictContentHash(item.content)}`;
    const of = first.get(hash);
    if (of !== undefined && !isExisting.has(item.id)) out.set(item.id, { of, by: "strict" });
    else {
      if (of === undefined) first.set(hash, item.id);
      kept.push(item);
    }
  }
  // The lint names the earlier item by id, so each item takes a stand-in id
  // that sorts in the order above, and the match is mapped back.
  const width = String(kept.length).length;
  const standIn = kept.map((item, i) => ({ ...item, id: `r${String(i).padStart(width, "0")}` }));
  const back = new Map(standIn.map((s, i) => [s.id, kept[i] as MemoryItem]));
  for (const m of findNearDuplicates(standIn, threshold, (i) => strictContentHash(i.content))
    .matches) {
    const item = back.get(m.item.id) as MemoryItem;
    if (isExisting.has(item.id)) continue;
    out.set(item.id, { of: (back.get(m.of.id) as MemoryItem).id, by: "near" });
  }
  return out;
}
