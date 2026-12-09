// A LINE chat export in text (card TW22's review fix pass, step 5): the
// `.txt` file of a chat's Settings > Export chat history. Ported from
// NotYuSheng/Doppelganger at 681ab52c4338216b3c943ea8eeb857772411c2ad (MIT,
// "Copyright (c) 2025 Ong Yu Sheng"; docs/absorbed.md, NOTICE), its
// ingest/adapters/line.py and the helpers of ingest/adapters/textexport.py:
// the header (`[LINE] Chat history with ...`, its Japanese form) and the
// saved-on line skipped; a date line (`2026/01/25 Sun`, `2018/07/10(火)`,
// `Sun, 01/25/2026`) setting the day; a message line `time<TAB>sender<TAB>
// text`, the time in 24 hours or with an AM/PM or 午前/午後 marker; a
// message in double quotes running over lines until the closing quote; an
// unquoted line after a message joined to it; a line with an empty sender,
// or one tab only, a notice; placeholders (`[Sticker]`, `[Photo]` and their
// Japanese forms), calls and unsent notices not typed; odd spaces made
// plain and invisible marks dropped. Rewritten to this package's reader
// contract, with these changes: every message names its sender's display
// name as its author's id, and core finds it the person's only when that
// name is one of hers (`--me`, exact and case-sensitive), where Doppelganger
// takes the sender the header does not name, or --self-name; a time, which
// the export writes in the phone's own zone with none named, is read as
// UTC; and a file that opens with the `[LINE]` header but holds no message
// is refused, rather than read as empty.
import { headOf, textLines, textOf } from "../jsonl.ts";
import {
  cleanText,
  type IngestRecord,
  type ReadResult,
  type SourceInput,
  type SyncReader,
  UnknownFormatError,
} from "../reader.ts";

const HEADER = /^\[LINE\]/;
const SAVED_ON = /^(?:Saved on|保存日時)\s*[:：]/;
const DATE_YMD =
  /^(?<y>\d{4})[./-](?<m>\d{1,2})[./-](?<d>\d{1,2})(?:\s*[(（]?[^\t\d]{0,12}[)）]?)?\s*$/;
const DATE_MDY = /^(?:[A-Za-z]{3,9},?\s+)?(?<m>\d{1,2})\/(?<d>\d{1,2})\/(?<y>\d{4})\s*$/;
const TIME = String.raw`(?<a1>AM|PM|午前|午後)?\s*(?<h>\d{1,2}):(?<min>\d{2})\s*(?<a2>AM|PM)?`;
const MESSAGE = new RegExp(String.raw`^${TIME}\t(?<sender>[^\t]*)\t(?<text>.*)$`);
const NOTICE = new RegExp(String.raw`^${TIME}\t[^\t]*$`);
const ODD_SPACES = /[   ]/g;
const INVISIBLE = /[​‎‏‪-‮⁦-⁩﻿]/g;
const PLACEHOLDERS = new Set([
  "[sticker]",
  "[photo]",
  "[video]",
  "[file]",
  "[gif]",
  "[voice message]",
  "[audio]",
  "[contact]",
  "[location]",
  "[album]",
  "[note]",
  "[poll]",
  "[スタンプ]",
  "[写真]",
  "[動画]",
  "[ファイル]",
  "[ボイスメッセージ]",
  "[連絡先]",
  "[位置情報]",
  "[アルバム]",
  "[ノート]",
  "[投票]",
  "スタンプ",
  "写真",
  "動画",
]);
const NOT_TYPED = [
  /^☎/,
  /unsent a message\.?$/i,
  /メッセージの送信を取り消しました$/,
  /^\[poll\]/i,
  /^\[投票\]/,
];

const clean = (line: string) => line.replace(INVISIBLE, "").replace(ODD_SPACES, " ");

/** A 12-hour clock's hour in 24 hours, by its marker (Doppelganger's hour_24). */
function hour24(hour: number, marker: string | undefined): number {
  if ((marker === "PM" || marker === "午後") && hour < 12) return hour + 12;
  if ((marker === "AM" || marker === "午前") && hour === 12) return 0;
  return hour;
}

/** A date line's day, or undefined when the line is not one or names no real day. */
function dateOf(line: string): [number, number, number] | undefined {
  const g = (DATE_YMD.exec(line) ?? DATE_MDY.exec(line))?.groups;
  if (g === undefined) return undefined;
  const [y, m, d] = [Number(g.y), Number(g.m), Number(g.d)];
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? [y, m, d] : undefined;
}

const typed = (text: string) =>
  !PLACEHOLDERS.has(text.toLowerCase()) && !NOT_TYPED.some((p) => p.test(text));

export const line: SyncReader = {
  name: "line",
  formats: "a LINE chat export in text (its English and Japanese headers and date lines)",
  recognises(input) {
    const first = textOf(headOf(input, 4096))
      .split("\n")
      .map(clean)
      .find((l) => l.trim() !== "");
    return first !== undefined && HEADER.test(first);
  },
  read(input: SourceInput): ReadResult {
    const entries: { line: number; ts: string; sender: string; text: string[] }[] = [];
    let day: [number, number, number] | undefined;
    let current: (typeof entries)[number] | undefined;
    let quoted = false;
    let n = 0;
    for (const { line: raw } of textLines(input)) {
      n++;
      const l = clean(raw);
      if (quoted && current !== undefined) {
        if (l.endsWith('"')) {
          current.text.push(l.slice(0, -1));
          quoted = false;
        } else current.text.push(l);
        continue;
      }
      if (HEADER.test(l) || SAVED_ON.test(l)) continue;
      const date = dateOf(l);
      if (date !== undefined) {
        day = date;
        current = undefined;
        continue;
      }
      const m = MESSAGE.exec(l)?.groups;
      if (m !== undefined && day !== undefined) {
        const sender = (m.sender as string).trim();
        if (sender === "") {
          current = undefined;
          continue;
        }
        let text = m.text as string;
        if (text.startsWith('"') && !(text.length > 1 && text.endsWith('"'))) {
          quoted = true;
          text = text.slice(1);
        } else if (text.length > 1 && text.startsWith('"') && text.endsWith('"'))
          text = text.slice(1, -1);
        const h = hour24(Number(m.h), m.a1 ?? m.a2);
        const ts = new Date(Date.UTC(day[0], day[1] - 1, day[2], h, Number(m.min))).toISOString();
        current = { line: n, ts, sender, text: [text] };
        entries.push(current);
        continue;
      }
      if (NOTICE.test(l) || l.trim() === "") {
        current = undefined;
        continue;
      }
      current?.text.push(l);
    }
    if (entries.length === 0)
      throw new UnknownFormatError(
        "line: the file opens with LINE's header but holds no message line (time, a tab, a sender, a tab, the text, under a date line); nothing read from it",
      );
    const records: IngestRecord[] = entries.map((e) => {
      const text = e.text.join("\n").trim();
      const words = text !== "" && typed(text);
      return {
        source: "line",
        record_id: `line-${e.line}`,
        author: { role: "person", id: e.sender, typed: words },
        kind: words ? "message" : "attachment",
        ts: e.ts,
        text: words ? cleanText(text) : "",
        sha256: input.sha256,
        locator: `line:${e.line}`,
      };
    });
    return { reader: "line", version: "LINE chat history text", records, skipped: 0 };
  },
};
