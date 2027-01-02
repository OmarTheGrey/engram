// Reading a field of stored JSON text (an item's body, an event's) in SQL,
// whatever the text holds (card GV59d1). A database's own reader refuses text
// the plane accepts, and refuses it by failing the whole statement, so one
// such item would put every guard that meets it out of service:
//
// - Postgres reads every escape of a text it takes a path of, wherever it
//   stands, and has no text for a lone surrogate or for U+0000: `->`, `#>` and
//   `->>` over a cast to json, and any cast to jsonb, throw on a body that
//   holds `\ud83d` alone or `\u0000`, though neither is in the field asked for.
// - SQLite's reader takes both, and refuses text nested deeper than a
//   thousand levels.
//
// So no statement casts or takes a path of stored text itself: it asks
// `storedJson` for a form that cannot fail.
//
// On SQLite the form is the text, or for one its reader refuses what
// JavaScript reads of it (`shallow`), so every field is exact. On Postgres it
// is the text with each pair of backslashes, and then each `\u`, written
// without a backslash (`storedForm`). That changes a value that held one, to
// a value that holds a `~`, and two such values may become one. So on
// Postgres a field read this way may only
//
// (a) be compared with a fixed value (`fixedValue`: no backslash, no `~`), to
//     which it is equal exactly when the stored value is; or
// (b) choose candidates that JavaScript then judges on the true row, where the
//     value sought goes through `storedForm` too, so no true one is lost.
//
// Never decide an id, a scope or an actor on it alone. A number, and an id of
// the form items have, hold no backslash and are read as they are.
import type { Db } from "./db.ts";

/** The SQLite function that reads a text nested deeper than SQLite's own reader goes (openSqlite registers it on each connection). */
export const SHALLOW = "engram_shallow";

/** Of a record, the fields a statement reads, its content as its facet alone. */
function fields(record: Record<string, unknown>): Record<string, unknown> {
  const { confidence, lineage, version, content, grants } = record;
  const { id, scope, owner, sensitivity, category } = record;
  const facet =
    content !== null && typeof content === "object" && !Array.isArray(content)
      ? (content as { facet?: unknown }).facet
      : undefined;
  return {
    confidence,
    lineage,
    content: typeof facet === "string" ? { facet } : {},
    grants,
    version,
    id,
    scope,
    owner,
    class: record.class,
    sensitivity,
    category,
  };
}

/**
 * Of stored text, the fields the plane's statements read, as JSON its nesting
 * keeps no reader from: an item's `confidence`, `lineage`, `grants`,
 * `version`, its id, scope, owner, class and labels and, of the content, its
 * `facet`, when it is a record and the facet a string; of an event its
 * `reason`, `policy_id` and `ts` and, of the item it carries, those same
 * fields and its provenance's `ref` (cards GV59d4 and GV59d2). Null for text
 * that is no JSON object.
 */
export function shallow(text: unknown): string | null {
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(String(text));
  } catch {
    return null;
  }
  if (body === null || typeof body !== "object") return null;
  const { reason, policy_id, ts } = body;
  const item = body.item as
    | (Record<string, unknown> & { provenance?: { ref?: unknown } })
    | null
    | undefined;
  return JSON.stringify({
    ...fields(body),
    reason,
    policy_id,
    ts,
    item:
      item !== null && typeof item === "object"
        ? {
            ...fields(item),
            scope: item.scope,
            owner: item.owner,
            provenance: { ref: item.provenance?.ref },
          }
        : undefined,
  });
}

/** A JSON text as `storedJson` reads it: what a value sought in it goes through first. */
export function storedForm(db: Pick<Db, "dialect">, json: string): string {
  return db.dialect === "postgres" ? json.replaceAll("\\\\", "~~").replaceAll("\\u", "~u") : json;
}

/** The stored text the SQL expression `text` gives, as JSON that a path may be taken of, whatever it holds. */
export function storedJson(db: Pick<Db, "dialect">, text: string): string {
  // Pairs first, from the left as `replace` goes, so the backslash of a `\u`
  // that is left is one that begins an escape. A string's backslashes come in
  // runs that begin one.
  return db.dialect === "postgres"
    ? `CAST(replace(replace(${text}, '\\\\', '~~'), '\\u', '~u') AS json)`
    : `(CASE WHEN json_valid(${text}) THEN ${text} ELSE ${SHALLOW}(${text}) END)`;
}

/** The JSON text of a field of stored text, NULL where there is none; on Postgres in its stored form (above). */
export function storedField(
  db: Pick<Db, "dialect">,
  text: string,
  ...path: readonly [string, ...string[]]
): string {
  const json = storedJson(db, text);
  return db.dialect === "postgres"
    ? `CAST(${json}${path.map((p) => ` -> '${p}'`).join("")} AS text)`
    : `(${json} -> '$.${path.join(".")}')`;
}

/** The same field as text, when it is a string. */
export function storedText(
  db: Pick<Db, "dialect">,
  text: string,
  ...path: readonly [string, ...string[]]
): string {
  const json = storedJson(db, text);
  if (db.dialect !== "postgres") return `(${json} ->> '$.${path.join(".")}')`;
  const last = path.length - 1;
  return `(${json}${path.map((p, n) => ` ${n === last ? "->>" : "->"} '${p}'`).join("")})`;
}

/**
 * A number a stored record holds under `key` at its top, as text that begins
 * with it (`numberOf` reads it), NULL where there is none. On Postgres without
 * reading the text as JSON where the key stands in it once, which takes half
 * the time a cast does: a quote inside a string is stored with a backslash, so
 * the key and its colon stand as they are only where a record has the key.
 * Where one inside it has it too, the field is read by its path.
 */
export function storedNumber(db: Pick<Db, "dialect">, text: string, key: string): string {
  if (db.dialect !== "postgres") return storedField(db, text, key);
  const at = `"${key}":`;
  return `CASE WHEN ${text} LIKE '%${at}%${at}%' THEN ${storedField(db, text, key)} WHEN ${text} LIKE '%${at}%' THEN left(split_part(${text}, '${at}', 2), 32) END`;
}

/** The number storedNumber's text begins with. */
export const numberOf = (stored: unknown): number =>
  Number(/^\s*(-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?)/.exec(String(stored))?.[1] ?? Number.NaN);

/** Whether a value may be compared with a field by (a): it is stored as it is written, and no other value's stored form is its own. */
export const fixedValue = (value: string): boolean =>
  JSON.stringify(value) === `"${value}"` && !value.includes("~");
