// Whether an entry was answered as it should be (card GV59a, Entry.answer).
// The tests hold every example to it, and card GV59b's harness refuses to
// time one whose answer is not this: a fast wrong answer is no good time.
import type { Entry, Json } from "./entry.ts";

/** What a run of an entry gave: its text, its data when it has any, and the events the log gained. */
export interface Got {
  text: string;
  data?: unknown;
  appended?: Readonly<Record<string, number>>;
  /** Whether what is drawn is other than before. */
  changed?: boolean;
}

/** What is at a path of an answer (`items`, `answer.evidence`, `0.key`). */
export const at = (data: unknown, path: string): unknown =>
  path === ""
    ? data
    : path
        .split(".")
        .reduce<unknown>(
          (v, key) => (v as Record<string, unknown> | null | undefined)?.[key],
          data,
        );

const size = (v: unknown): number =>
  Array.isArray(v)
    ? v.length
    : typeof v === "number"
      ? v
      : v !== null && typeof v === "object"
        ? Object.keys(v).length
        : 0;

/** What is wrong with an answer, in words; undefined for a right one. */
export function wrong(entry: Entry, got: Got): string | undefined {
  const { says, counts, appends, changes } = entry.answer;
  if (says !== undefined && !new RegExp(says).test(got.text)) return `it does not say /${says}/`;
  if (counts !== undefined) {
    const n = size(at(got.data, counts[0]));
    if (n < counts[1]) return `${counts[0]} has ${n}, not ${counts[1]} or more`;
  }
  for (const [op, least] of Object.entries(appends ?? {}))
    if ((got.appended?.[op] ?? 0) < least)
      return `the log gained ${got.appended?.[op] ?? 0} ${op}, not ${least}`;
  if (changes === true && got.changed === false) return "nothing it draws has changed";
  return undefined;
}

/** Data as JSON, or undefined when it is none: a command's --json, a body. */
export function asData(text: string): Json | undefined {
  try {
    return JSON.parse(text) as Json;
  } catch {
    return undefined;
  }
}
