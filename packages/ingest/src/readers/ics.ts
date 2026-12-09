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
// and then as `external`; the addresses that accepted it (PARTSTAT=ACCEPTED)
// ride on the record as `accepted_by`, which the stage plan reads to stage
// the person's own acceptance (the window and a count of attendees, none of
// the organiser's words; card TW22's review fix pass) and then drops.
// Attendees are otherwise kept as a count only, never a name or an address.
// A cancelled event, and one whose time names a zone the file does not
// define (a VTIMEZONE), is `other` with no text: its window cannot be
// stated. A recurring event is read at its first occurrence. A calendar that
// is not VERSION 2.0 is refused, as is one ical.js cannot parse; one event
// whose times ical.js cannot read is skipped and counted, the rest read.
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
    // One event that ical.js cannot map (a DTSTART of `notadate` throws only
    // when read) is counted as skipped, and the rest are read (card TW22's
    // review fix pass); before, it took the whole stage down.
    let skipped = 0;
    const records: IngestRecord[] = [];
    for (const [i, v] of cal.getAllSubcomponents("vevent").entries())
      try {
        records.push(eventRecord(v, i, input, zones));
      } catch {
        skipped++;
      }
    return { reader: "ics", version: "iCalendar 2.0", records, skipped };
  },
};

/** The PARTSTAT of an attendee property, upper-cased; NEEDS-ACTION when it states none. */
const partstat = (p: InstanceType<typeof ICAL.Property>) => {
  const s = p.getParameter("partstat");
  return typeof s === "string" ? s.toUpperCase() : "NEEDS-ACTION";
};

/** One VEVENT as a record (see the module comment); throws when ical.js cannot read its times. */
function eventRecord(
  v: Component,
  i: number,
  input: SourceInput,
  zones: Map<string, Component>,
): IngestRecord {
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
  if (start === undefined || (typeof status === "string" && status.toUpperCase() === "CANCELLED"))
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
  const accepted = event.attendees
    .filter((p) => partstat(p) === "ACCEPTED")
    .map((p) => addressOf(p.getFirstValue()))
    .filter((a): a is string => a !== undefined);
  return {
    ...base,
    kind: "event",
    ts: start,
    ...(end === undefined ? {} : { valid_to: end }),
    ...(accepted.length === 0 ? {} : { accepted_by: accepted }),
    text: cleanText(words.join("\n")),
  };
}
