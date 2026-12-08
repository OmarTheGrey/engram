// Third parties' identifiers inside a person's own text (card TW22, ADR 0063
// decision 4): before a stage writes a record of a source that names more
// than one party (a mail, a calendar, a chat), every address, phone number
// and other personal-data match the content guards' own table finds
// (core's `scan` over the `pii` rules, packages/core/src/policy/secrets.ts,
// reused through core's export, never copied) and every Slack mention of a
// member, every WhatsApp mention of a number (`@<digits>`) and every
// Telegram-style handle (`@name`) becomes a pseudonym: `[<kind>-<n>]`, numbered in the order first
// seen within one batch, so the same identifier is the same pseudonym every
// time the batch meets it, and the next batch starts again at 1. An
// identifier that is one of the person's own ids becomes `[me]`. A pseudonym
// is plain text no guard rule matches, so the screen then stages the row.
//
// What this does not do: names. A third party's name is not redacted, since
// "Regex PII has low recall on names and addresses"
// (docs/research/twin/06-ingestion-and-interop.md, F6); a model's name
// redaction is card TW25's step, and no document claims names are removed.
// A guard narrows exposure; it is never described as removing personal data
// (ADR 0039). Card TW47's check-digit detectors join the `pii` rules this
// reads once TW47 merges; nothing here changes for them.
import { type Finding, type OwnerIdentity, scan } from "@engram/core";

/** A batch's pseudonym table: each identifier seen, by its normalised form, and its pseudonym. */
export interface Pseudonyms {
  readonly byValue: Map<string, string>;
  readonly next: Map<string, number>;
}

/** An empty table: one per batch. */
export const newPseudonyms = (): Pseudonyms => ({ byValue: new Map(), next: new Map() });

/** A Slack member mention: `<@U...>`, with an optional `|label`. */
const MENTION = /<@([UW][A-Z0-9]{2,})(?:\|[^>]*)?>/g;

/** A WhatsApp mention of a member by number: `@` and 6 to 15 digits, not inside a word or an address. */
const NUMBER_MENTION = /(?<![\w@.])@(\d{6,15})(?![\w@])/g;
/** A Telegram-style handle: `@`, a letter, then 4 to 31 letters, digits or underscores, not inside an address. */
const HANDLE = /(?<![\w@.])@([A-Za-z][A-Za-z0-9_]{4,31})(?![\w@])/g;

/** One identifier in a text: its span, its kind for the pseudonym, and its normalised value. */
interface Hit {
  start: number;
  end: number;
  kind: string;
  value: string;
}

/** The pseudonym kind of a guard finding: `pii/email` is `email`, `pii/payment-card` is `card`. */
const kindOf = (f: Finding) => {
  const k = f.kind.replace(/^pii\//, "");
  return k === "payment-card" ? "card" : k;
};

/**
 * A value as two sightings of one identifier share it: lower case for an
 * address, a member or a handle; for a phone number its last nine digits, so
 * `+20 100 123 4567` and `0100 123 4567` are one number (two numbers that
 * share their last nine digits share a pseudonym, which hides more, never
 * less); digits and letters only otherwise.
 */
const normalise = (kind: string, raw: string) => {
  if (kind === "email" || kind === "member" || kind === "handle") return raw.toLowerCase();
  const plain = raw.replace(/[^0-9A-Za-z]/g, "");
  return kind === "phone" && /^\d{9,}$/.test(plain) ? plain.slice(-9) : plain;
};

/** Every identifier in `text`, in order, overlaps resolved by the guard's own scan. */
function hits(text: string): Hit[] {
  const found: Hit[] = scan(text, new Set(["pii"])).map((f) => ({
    start: f.start,
    end: f.end,
    kind: kindOf(f),
    value: normalise(kindOf(f), text.slice(f.start, f.end)),
  }));
  for (const [pattern, kind] of [
    [MENTION, "member"],
    [NUMBER_MENTION, "phone"],
    [HANDLE, "handle"],
  ] as const) {
    for (const m of text.matchAll(pattern)) {
      const start = m.index ?? 0;
      const end = start + m[0].length;
      if (found.some((h) => h.start < end && start < h.end)) continue;
      found.push({ start, end, kind, value: normalise(kind, m[1] as string) });
    }
  }
  return found.sort((a, b) => a.start - b.start);
}

const owns = (identity: OwnerIdentity, value: string) =>
  identity.ids.some((id) => {
    const own = id.toLowerCase();
    return own === value.toLowerCase() || own === `@${value.toLowerCase()}`;
  });

/** What `redact` did to one text. */
export interface Redacted {
  text: string;
  /** Third parties' identifiers replaced (the person's own, made `[me]`, not counted). */
  replaced: number;
}

/**
 * `text` with every identifier replaced: the person's own by `[me]`, a third
 * party's by its pseudonym in `table`, made on first sight. Pure but for the
 * table, which it fills.
 */
export function redact(text: string, identity: OwnerIdentity, table: Pseudonyms): Redacted {
  let out = "";
  let at = 0;
  let replaced = 0;
  for (const h of hits(text)) {
    if (h.start < at) continue;
    out += text.slice(at, h.start);
    if (owns(identity, h.value)) out += "[me]";
    else {
      const key = `${h.kind}:${h.value}`;
      let name = table.byValue.get(key);
      if (name === undefined) {
        const n = (table.next.get(h.kind) ?? 0) + 1;
        table.next.set(h.kind, n);
        name = `[${h.kind}-${n}]`;
        table.byValue.set(key, name);
      }
      out += name;
      replaced++;
    }
    at = h.end;
  }
  return { text: out + text.slice(at), replaced };
}

/**
 * How many third parties' identifiers `text` holds: the guard table's
 * personal-data matches, Slack member mentions, number mentions and handles that are not one of the
 * person's own ids. The count card TW22 names: zero in every row that can be
 * granted.
 */
export const thirdPartyIdentifiers = (text: string, identity: OwnerIdentity): number =>
  hits(text).filter((h) => !owns(identity, h.value)).length;
