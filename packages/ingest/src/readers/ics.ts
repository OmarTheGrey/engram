// A calendar in iCalendar (card TW22; RFC 5545, VERSION 2.0), parsed by
// ical.js 2.2.1 (MPL-2.0, depended on unmodified; docs/deps.md). Each event
// is one record. Its author is its ORGANIZER's address, lower-cased (an
// event with no organiser is the calendar owner's own, as in a personal
// calendar's export, so the record names no id: point this reader at the
// person's own calendar export, since a single invite saved without an
// ORGANIZER line would read as hers, its text still redacted); core's authorship decides
// whether that is the person. An event the person organised is her
// commitment, its words hers: the SUMMARY and the DESCRIPTION, with the
// event's start as `ts` and its end as `valid_to`, so a staged row holds the
// commitment for its window. An event another person organised and the
// person accepted is read as that person's words: staged only on request,
// and then as `external`. Attendees are kept as a count only, never a name
// or an address. A cancelled event, and one whose time names a zone the file
// does not define (a VTIMEZONE), is `other` with no text: its window cannot
// be stated. A recurring event is read at its first occurrence. A calendar
// that is not VERSION 2.0 is refused, as is one ical.js cannot parse.
import ICAL from "ical.js";
import { headOf, textOf, wholeText } from "../jsonl.ts";
import {
  cleanText,
  type IngestRecord,
  PERSON,
  type Reader,
  type ReadResult,
  type SourceInput,
  UnknownFormatError,
} from "../reader.ts";

type Time = InstanceType<typeof ICAL.Time>;
type Component = InstanceType<typeof ICAL.Component>;

/** An iCalendar time as ISO 8601 UTC: a date at midnight UTC, a floating time read as UTC; undefined for a zone the file does not define. */
function isoOf(t: Time | null | undefined, zones: Map<string, Component>): string | undefined {
  if (t === null || t === undefined) return undefined;
  const local = Date.UTC(
    t.year,
    t.month - 1,
    t.day,
    t.isDate ? 0 : t.hour,
    t.isDate ? 0 : t.minute,
    t.isDate ? 0 : t.second,
  );
  if (t.isDate || t.zone?.tzid === "UTC") return new Date(local).toISOString();
  const tzid = (t as unknown as { timezone?: string | null }).timezone;
  if (tzid === undefined || tzid === null || tzid === "") return new Date(local).toISOString();
  const zone = zones.get(tzid);
  if (zone === undefined) return undefined;
  const offset = new ICAL.Timezone(zone).utcOffset(t);
  return new Date(local - offset * 1000).toISOString();
}

const addressOf = (value: unknown): string | undefined => {
  if (typeof value !== "string") return undefined;
  const a = value
    .replace(/^mailto:/i, "")
    .trim()
    .toLowerCase();
  return a === "" ? undefined : a;
};

export const ics: Reader = {
  name: "ics",
  formats: "an iCalendar file, VERSION 2.0 (RFC 5545), parsed by ical.js",
  recognises(input) {
    return /^BEGIN:VCALENDAR\r?$/im.test(textOf(headOf(input, 64)).split("\n", 1)[0] ?? "");
  },
  read(input: SourceInput): ReadResult {
    let cal: Component;
    try {
      cal = new ICAL.Component(ICAL.parse(wholeText(input)));
    } catch (e) {
      throw new UnknownFormatError(
        `ics: the calendar does not parse (${(e as Error).message}); nothing read from it`,
      );
    }
    const version = cal.getFirstPropertyValue("version");
    if (version !== "2.0")
      throw new UnknownFormatError(
        `ics: the calendar states VERSION ${String(version)}, and this reader knows 2.0 only; nothing read from it`,
      );
    const zones = new Map<string, Component>();
    for (const z of cal.getAllSubcomponents("vtimezone")) {
      const id = z.getFirstPropertyValue("tzid");
      if (typeof id === "string") zones.set(id, z);
    }
    const records: IngestRecord[] = cal.getAllSubcomponents("vevent").map((v, i) => {
      const event = new ICAL.Event(v);
      const uid = typeof event.uid === "string" && event.uid !== "" ? event.uid : `index-${i}`;
      const organiser = addressOf(event.organizer);
      const author: IngestRecord["author"] =
        organiser === undefined ? PERSON(true) : { role: "person", id: organiser, typed: true };
      const start = isoOf(event.startDate, zones);
      const end = isoOf(event.endDate, zones);
      const status = v.getFirstPropertyValue("status");
      const base = {
        source: "ics" as const,
        record_id: uid,
        author,
        sha256: input.sha256,
        locator: `event:${i + 1}`,
        attendees: event.attendees.length,
      };
      if (
        start === undefined ||
        (typeof status === "string" && status.toUpperCase() === "CANCELLED")
      )
        return {
          ...base,
          author: { ...author, typed: false },
          kind: "other",
          ts: start ?? null,
          text: "",
        };
      const words = [event.summary, event.description]
        .filter((t): t is string => typeof t === "string" && t.trim() !== "")
        .map((t) => t.trim());
      return {
        ...base,
        kind: "event",
        ts: start,
        ...(end === undefined ? {} : { valid_to: end }),
        text: cleanText(words.join("\n")),
      };
    });
    return { reader: "ics", version: "iCalendar 2.0", records, skipped: 0 };
  },
};
