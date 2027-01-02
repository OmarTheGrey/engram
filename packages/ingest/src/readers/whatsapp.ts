// A WhatsApp chat export in text (card TW22, step 5): the `.txt` file of a
// chat's "Export chat > Without media". Ported from NotYuSheng/Doppelganger
// at 681ab52c4338216b3c943ea8eeb857772411c2ad (MIT, "Copyright (c) 2025 Ong
// Yu Sheng"; docs/absorbed.md, NOTICE), its ingest/adapters/whatsapp.py: the
// two prefix shapes (iOS `[date, time] Sender: text`, Android `date, time -
// Sender: text`), the loose timestamp and its locale spellings, the date
// order settled once per file from a date whose first or second field is
// over 12 (day first when none settles it), a line without a prefix joined to
// the message before it, a prefixed line with no sender (a notice) skipped,
// and media placeholders and invisible marks dropped. Rewritten to this
// package's reader contract, with these changes: a WhatsApp export never says
// who "you" are, so every message names its sender's display name as its
// author's id, and core finds it the person's only when that name is one of
// hers (`--me`), where Doppelganger requires --self-name; and a time, which
// the export writes in the phone's own zone with none named, is read as UTC.
import { headOf, textLines, textOf } from "../jsonl.ts";
import {
  cleanText,
  type IngestRecord,
  type ReadResult,
  type SourceInput,
  type SyncReader,
} from "../reader.ts";

// The space before AM or PM belongs to it, so what follows a time without one is read one way (card GV66).
const TS_BARE = String.raw`\d{1,4}[.\-/]\d{1,2}[.\-/]\d{1,4}(?:,\s*|\s+)\d{1,2}[:.]\d{2}(?:[:.]\d{2})?(?:\s*[APap]\.?[Mm]\.?)?`;
const LINE_PATTERNS = [
  new RegExp(String.raw`^\[\s*(?<ts>${TS_BARE})\s*\]\s+(?<sender>[^:]{1,100}?):\s(?<text>.*)$`),
  new RegExp(String.raw`^(?<ts>${TS_BARE})\s+-\s+(?<sender>[^:]{1,100}?):\s(?<text>.*)$`),
];
const HAS_PREFIX = new RegExp(String.raw`^(?:\[\s*${TS_BARE}\s*\]\s|${TS_BARE}\s+-\s)`);
const ODD_SPACES = /[   ]/g;
const INVISIBLE = /[​‎‏‪-‮]/g;
const MEDIA = new Set([
  "<media omitted>",
  "<médias omis>",
  "image omitted",
  "video omitted",
  "audio omitted",
  "sticker omitted",
  "gif omitted",
  "document omitted",
  "contact card omitted",
  "this message was deleted",
  "you deleted this message",
]);

const clean = (line: string) => line.replace(INVISIBLE, "").replace(ODD_SPACES, " ");

function match(line: string): { ts: string; sender: string; text: string } | undefined {
  for (const p of LINE_PATTERNS) {
    const g = p.exec(line)?.groups;
    if (g !== undefined)
      return { ts: g.ts as string, sender: (g.sender as string).trim(), text: g.text as string };
  }
  return undefined;
}

/** A timestamp's date fields and time, normalised (Doppelganger's _normalize_ts). */
function parts(raw: string): { d: number[]; h: number; m: number; s: number } | undefined {
  const t = raw.replace(/\s+/g, " ").trim();
  const g =
    /^(\d{1,4})[.\-/](\d{1,2})[.\-/](\d{1,4})(?:,\s*|\s+)(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?\s*([APap])?\.?\s?[Mm]?\.?$/.exec(
      t,
    );
  if (g === null) return undefined;
  let h = Number(g[4]);
  const pm = g[7]?.toUpperCase();
  if (pm !== undefined) {
    if (h < 1 || h > 12) return undefined;
    h = (h % 12) + (pm === "P" ? 12 : 0);
  }
  return {
    d: [Number(g[1]), Number(g[2]), Number(g[3])],
    h,
    m: Number(g[5]),
    s: Number(g[6] ?? 0),
  };
}

/** Day first, month first, or undefined when no date in the file settles it (Doppelganger's _detect_dayfirst). */
function dayFirst(stamps: Iterable<string>): boolean | undefined {
  for (const raw of stamps) {
    const p = parts(raw);
    if (p === undefined) continue;
    if ((p.d[0] as number) > 12) return true;
    if ((p.d[1] as number) > 12) return false;
  }
  return undefined;
}

/** A timestamp as ISO 8601, read as UTC; null when it is not a date and time. */
function iso(raw: string, dayfirst: boolean): string | null {
  const p = parts(raw);
  if (p === undefined) return null;
  const [a, b, c] = p.d as [number, number, number];
  const [day, month] = dayfirst ? [a, b] : [b, a];
  const year = c < 100 ? 2000 + c : c;
  if (month < 1 || month > 12 || day < 1 || day > 31 || p.h > 23 || p.m > 59 || p.s > 59)
    return null;
  const d = new Date(Date.UTC(year, month - 1, day, p.h, p.m, p.s));
  return d.getUTCDate() === day ? d.toISOString() : null;
}

const linesOf = function* (input: SourceInput) {
  for (const { line } of textLines(input)) yield clean(line);
};

export const whatsapp: SyncReader = {
  name: "whatsapp",
  formats: "a WhatsApp chat export in text (the iOS and Android prefix shapes)",
  recognises(input) {
    const first = textOf(headOf(input, 4096))
      .split("\n")
      .map(clean)
      .find((l) => l.trim() !== "");
    return first !== undefined && HAS_PREFIX.test(first);
  },
  read(input: SourceInput): ReadResult {
    const stamps = function* () {
      for (const line of linesOf(input)) {
        const hit = match(line);
        if (hit !== undefined) yield hit.ts;
      }
    };
    const dayfirst = dayFirst(stamps()) ?? true;
    const entries: { line: number; ts: string | null; sender: string; text: string[] }[] = [];
    let n = 0;
    for (const line of linesOf(input)) {
      n++;
      const hit = match(line);
      if (hit !== undefined) {
        const ts = iso(hit.ts, dayfirst);
        if (ts === null) {
          entries.at(-1)?.text.push(line);
          continue;
        }
        entries.push({ line: n, ts, sender: hit.sender, text: [hit.text] });
      } else if (!HAS_PREFIX.test(line)) entries.at(-1)?.text.push(line);
    }
    const records: IngestRecord[] = entries.map((e) => {
      const text = e.text.join("\n").trim();
      const media = MEDIA.has(text.toLowerCase());
      return {
        source: "whatsapp",
        record_id: `line-${e.line}`,
        author: { role: "person", id: e.sender, typed: !media },
        kind: media ? "attachment" : "message",
        ts: e.ts,
        text: media ? "" : cleanText(text),
        sha256: input.sha256,
        locator: `line:${e.line}`,
      };
    });
    return { reader: "whatsapp", version: "WhatsApp chat export text", records, skipped: 0 };
  },
};
