// What the gateway says of a reply, beside it and never inside its prose
// (card GV36): the AI label, how the guard went, and the items released to
// the model, by id. In headers before the reply (GUARD_HEADERS), and in the
// field `engram` of a whole reply or of a stream's last chunk, which adds what
// only the finished reply can tell: its citations, checked, and in strict
// mode whether it was withheld and why. No content, no count of what was
// filtered and no time: none of them is the caller's to know (ADR 0073,
// decision 3; card GV31).
import type { GuardState, Release, ReleasedItem } from "./guard.ts";
import type { Mode } from "./route.ts";
import type { Withheld } from "./strict.ts";

export const META_FORMAT = "engram.gateway/1";

/** The headers a guarded reply carries. */
export const GUARD_HEADERS = {
  mode: "x-engram-mode",
  /** Who the guard ran as: the credential's own actor. */
  asker: "x-engram-asker",
  /** `complete`, `cut`, `undecided` or `none` (guard.ts GuardState). */
  guard: "x-engram-guard",
  /** Of a guard cut short: the rule and the stage. */
  cut: "x-engram-guard-cut",
  /** The read event that recorded the release. */
  read: "x-engram-read-id",
  /** The released items' ids, comma-separated; empty when nothing was. */
  released: "x-engram-released",
  label: "x-engram-label",
} as const;

/** The gateway's metadata of one reply. */
export interface Meta {
  format: typeof META_FORMAT;
  mode: Mode;
  label: string;
  asker: string;
  guard: { state: GuardState; read_id: string | null; cut: { rule: string; stage: string } | null };
  released: ReleasedItem[];
  /** The reply's citations of memory: verified when the item was released for this request. */
  citations: { item_id: string; verified: boolean }[];
  /** strict: why the reply was withheld (strict.ts), or null when it is the model's own. */
  withheld?: Withheld | null;
  /** Whether the upstream's reply came to its end; why the model ended it is each choice's finish_reason. */
  complete: boolean;
}

/** The AI label: that an AI system wrote the reply, and what memory it was shown. */
export function labelOf(release: Pick<Release, "released">, generated: boolean): string {
  const n = release.released.length;
  const shown =
    n === 0
      ? "no organisational memory was released to it"
      : `${n} ${n === 1 ? "item" : "items"} of organisational memory ${n === 1 ? "was" : "were"} released to it for this request`;
  return generated
    ? `Written by an AI model; ${shown}. No person has reviewed it.`
    : `Sent by an AI system; ${shown}. No model wrote it.`;
}

/** A header value: printable ASCII, anything else percent-encoded, since an actor id may be any text. */
export const headerText = (s: string) =>
  s.replace(/[^\x20-\x7e]/gu, (c) => {
    const bytes = new TextEncoder().encode(c);
    return [...bytes].map((b) => `%${b.toString(16).toUpperCase().padStart(2, "0")}`).join("");
  });

export function guardHeaders(
  mode: Mode,
  asker: string,
  release: Release,
  label: string,
): Record<string, string> {
  return {
    [GUARD_HEADERS.mode]: mode,
    [GUARD_HEADERS.asker]: headerText(asker),
    [GUARD_HEADERS.guard]: release.state,
    ...(release.cut === null
      ? {}
      : { [GUARD_HEADERS.cut]: `${release.cut.rule}; stage=${release.cut.stage}` }),
    ...(release.read_id === null ? {} : { [GUARD_HEADERS.read]: release.read_id }),
    [GUARD_HEADERS.released]: release.released.map((i) => i.item_id).join(","),
    [GUARD_HEADERS.label]: label,
  };
}
