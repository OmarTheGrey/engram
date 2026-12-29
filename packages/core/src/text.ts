// Which text the plane takes, and where (card GV72, ADR 0079). A leaf module:
// it imports zod alone, so actor.ts, the database layer and the store adapters
// may all ask it.
//
// An id decides who someone is, and it is compared in three places: in
// JavaScript, in SQL, and in the bytes a driver sends. They agree only on
// well-formed text without U+0000. Either driver writes a lone surrogate as
// U+FFFD, so two ids that differ by one are equal in SQL, and Postgres holds
// no text with U+0000 at all. U+FFFD itself is what such a loss leaves behind:
// an id that holds it may be two ids made one before it reached the plane, and
// it looks like each lone surrogate a log already holds. So an id holds none
// of the three, and is refused at the door otherwise.
//
// Content, references, notes and reasons are kept as JSON text, which holds
// every one of them as an escape, so they are kept as written. What JSON text
// cannot carry to every reader is depth: SQLite's reader stops at a thousand
// levels, and the plane's own check of an item runs out of stack a little past
// two thousand. Content is nested at most CONTENT_NESTING_MAX levels deep.
import { z } from "zod";

/** The rule that refuses an item or a grant change for its text: an id, or content nested too deep. */
export const TEXT_ID = "engram/write/text";

/** The deepest an item's content is nested: a record of plain values is one level. */
export const CONTENT_NESTING_MAX = 64;

/** Whether a database's text column holds `text` as it is, on either backend. */
export const storable = (text: string): boolean => text.isWellFormed() && !text.includes("\u0000");

/** Why `id` may not name a principal, a scope or a grant's holder, never repeating it; null when it may. */
export function idProblem(id: string): string | null {
  if (!id.isWellFormed()) return "holds half of a surrogate pair, which is no character";
  if (id.includes("\u0000")) return "holds the character U+0000";
  if (id.includes("\ufffd"))
    return "holds U+FFFD, the mark of a character that was lost, so it may be two ids made one";
  return null;
}

/**
 * `id` as a text column gives it back. Itself, but for one an older log holds:
 * half of a surrogate pair comes back as U+FFFD; SQLite's driver ends a text
 * at U+0000, where `person:a\u0000b` reads as `person:a`, who is anyone; and
 * on Postgres, which holds none, U+FFFD stands for it too (db/values.ts
 * columnText). So a column is held against this form, and whose it is against
 * the record.
 */
export const keptAs = (id: string, dialect: "sqlite" | "postgres"): string =>
  dialect === "postgres"
    ? id.toWellFormed().replaceAll("\u0000", "\ufffd")
    : (id.toWellFormed().split("\u0000", 1)[0] as string);

/** Both forms, for a row read where its database is not known. */
export const keptForms = (id: string): readonly string[] => [
  keptAs(id, "sqlite"),
  keptAs(id, "postgres"),
];

/** An id as a call or a configuration file gives it. A refinement, so no generated JSON Schema changes. */
export const SoundId = z
  .string()
  .min(1)
  .superRefine((id, ctx) => {
    const problem = idProblem(id);
    if (problem !== null) ctx.addIssue({ code: "custom", message: problem });
  });

/** Whether `value` is nested more than `max` levels deep. No recursion, so no depth runs it out of stack. */
export function nestedDeeper(value: unknown, max: number): boolean {
  let level: unknown[] = [value];
  for (let depth = 0; level.length > 0; depth++) {
    const inner: unknown[] = [];
    for (const v of level) {
      if (v === null || typeof v !== "object") continue;
      if (depth === max) return true;
      for (const x of Array.isArray(v) ? v : Object.values(v))
        if (x !== null && typeof x === "object") inner.push(x);
    }
    level = inner;
  }
  return false;
}
