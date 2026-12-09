// Review comments from a file the person saved (card TW23): the output of
// `gh api` for a pull request's review comments, its issue comments or its
// reviews, a JSON array whose entries each name their author
// (`user.login`), their text (`body`) and when (`created_at` or
// `submitted_at`). Read only when named (`--reviews <file>`), never by a
// walk. Each comment with text is one `review_comment` record, its author
// the login, so core's `authorship` decides whose it is against the
// person's logins: the person's own are `import`, a colleague's are staged
// only when asked, as `external` (stage.ts, `others`). Only the comment's
// text is kept: a review comment's `diff_hunk` quotes the code it is on and
// is never read into a record, nor is any other field. A file of another
// shape is refused by name, nothing guessed.
import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import {
  cleanText,
  type IngestRecord,
  isObject,
  isoTime,
  PERSON,
  type ReadResult,
  UnknownFormatError,
} from "../reader.ts";

/** The largest review file read: it is held in memory. */
export const MAX_REVIEWS_BYTES = 64 * 1024 * 1024;

/** An entry's author login, lower case: GitHub logins ignore case (review finding 4). */
const login = (entry: Record<string, unknown>): string | undefined => {
  const user = entry.user;
  return isObject(user) && typeof user.login === "string" && user.login !== ""
    ? user.login.toLowerCase()
    : undefined;
};

/**
 * The JSON values of `text` back to back, as `gh api --paginate` prints one
 * array per page (review finding 5); undefined when it is not such a run.
 * Brackets inside strings are skipped, so no comment's text splits a value.
 */
export function jsonValues(text: string): unknown[] | undefined {
  const out: unknown[] = [];
  let start = -1;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (c === "\\") escaped = true;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') inString = true;
    else if (c === "[" || c === "{") {
      if (depth === 0) start = i;
      depth++;
    } else if (c === "]" || c === "}") {
      depth--;
      if (depth < 0) return undefined;
      if (depth === 0) {
        try {
          out.push(JSON.parse(text.slice(start, i + 1)));
        } catch {
          return undefined;
        }
      }
    } else if (depth === 0 && !/\s/.test(c as string)) return undefined;
  }
  return depth === 0 && !inString ? out : undefined;
}

/**
 * The comments of a saved review file, one record each (see the module
 * comment); an UnknownFormatError for a file that is not such an array.
 */
export function readReviews(path: string, cwd: string): ReadResult & { path: string } {
  const file = resolve(cwd, path);
  const stat = statSync(file);
  if (stat.size > MAX_REVIEWS_BYTES)
    throw new UnknownFormatError(
      `${path} is ${stat.size} bytes, over the ${MAX_REVIEWS_BYTES} a review file may be; nothing read`,
    );
  const bytes = readFileSync(file);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  // One array, or gh api --paginate's one array per page, joined in order.
  const values = jsonValues(bytes.toString("utf8"));
  if (values === undefined || values.length === 0)
    throw new UnknownFormatError(`${path} is not JSON; a review file is gh api's JSON array`);
  const parsed: unknown = values.every(Array.isArray) ? values.flat() : undefined;
  if (!Array.isArray(parsed) || !parsed.every((e) => isObject(e) && login(e) !== undefined))
    throw new UnknownFormatError(
      `${path} is not gh api's array of review comments (each with user.login and body); nothing read`,
    );
  const records: IngestRecord[] = [];
  for (const [i, entry] of (parsed as Record<string, unknown>[]).entries()) {
    const body = typeof entry.body === "string" ? cleanText(entry.body) : "";
    if (body.trim() === "") continue;
    const id =
      typeof entry.id === "number" || typeof entry.id === "string" ? String(entry.id) : `${i + 1}`;
    records.push({
      source: "gh-reviews",
      record_id: id,
      author: { ...PERSON(true), id: login(entry) as string },
      kind: "review_comment",
      ts: isoTime(entry.created_at) ?? isoTime(entry.submitted_at),
      text: body,
      sha256,
      locator: `comment:${id.replace(/[\r\n]/g, "_")}`,
    });
  }
  return {
    reader: "gh-reviews",
    path,
    source: { path, size: stat.size, mtime: stat.mtime.toISOString(), sha256 },
    version: "gh api (review comments, issue comments or reviews)",
    records,
    skipped: 0,
  };
}
