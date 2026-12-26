// Card GV24's review: what a page shows of a server's words and of a time.
// plainText takes out the numbers of cards and decision records, which mean
// nothing to a reader of the console, and leaves the rest a sentence;
// humanTime reads as a person writes a time, exactTime is the exact UTC.
import { describe, expect, test } from "vitest";
import {
  exactTime,
  humanDay,
  humanText,
  humanTime,
  leftText,
  plainText,
  timedParts,
} from "../src/words.ts";

describe("card GV24: plain words", () => {
  test.each([
    ["this server needs a bearer credential (ADR 0042)", "this server needs a bearer credential"],
    [
      "admits only from a verified user-sourced actor (ADR 0046, decision 7): this server",
      "admits only from a verified user-sourced actor: this server",
    ],
    [
      "refused (unverified_actor, card TW16); serve with --keys",
      "refused (unverified_actor); serve with --keys",
    ],
    [
      "every scope it names (card GV50, ADR 0071's amendment of 2026-12-23): x",
      "every scope it names: x",
    ],
    [
      "named with --stats-reader (engram serve, engram mcp --http; card GV23); read them",
      "named with --stats-reader (engram serve, engram mcp --http); read them",
    ],
    ["an agent's content act is the model's (card TW38)", "an agent's content act is the model's"],
    ["(card TW40's review, F6) seen", "seen"],
    ["held (kept 3 days) (cards TW15 and TW19)", "held (kept 3 days)"],
    ["nothing to take out (a note, 4 items)", "nothing to take out (a note, 4 items)"],
    // What the message quotes is someone's own words: never touched.
    [
      'invalid purpose "pay (card V1234)" (card GV10): one of the list',
      'invalid purpose "pay (card V1234)": one of the list',
    ],
    ["", ""],
  ])("%s", (from, to) => {
    expect(plainText(from)).toBe(to);
    expect(plainText(to)).toBe(to);
  });
});

describe("card GV24: times", () => {
  test("human to the minute in UTC, exact to the millisecond", () => {
    expect(humanTime("2026-11-02T09:05:07.120Z")).toBe("2 Nov 2026, 09:05");
    expect(exactTime("2026-11-02T09:05:07.120Z")).toBe("2026-11-02 09:05:07.120 UTC");
    expect(exactTime("2026-11-02T09:05:07Z")).toBe("2026-11-02 09:05:07.000 UTC");
    // A time that is none is shown as it is.
    expect(humanTime("not a time")).toBe("not a time");
    expect(exactTime("not a time")).toBe("not a time");
  });
});

describe("card GV24: what is left until a time", () => {
  test.each([
    ["2026-11-19T12:30:00.000Z", "in 30 min"],
    ["2026-11-19T12:00:20.000Z", "in 1 min"],
    ["2026-11-19T17:59:00.000Z", "in 5 h"],
    ["2026-11-21T11:59:00.000Z", "in 47 h"],
    ["2026-11-26T12:00:00.000Z", "in 7 days"],
    ["2026-11-19T12:00:00.000Z", null],
    ["2026-11-19T09:00:00.000Z", null],
    ["never", null],
  ])("%s", (iso, left) => {
    expect(leftText(iso, Date.parse("2026-11-19T12:00:00.000Z"))).toBe(left);
  });
});

describe("card GV24: the times in a sentence", () => {
  test.each([
    [
      "from 2026-11-19T09:00:00.000Z, read at 2026-11-19T10:00:00Z",
      "from 19 Nov 2026, 09:00 UTC, read at 19 Nov 2026, 10:00 UTC",
    ],
    ["at 2026-11-04T12:00:00.000Z: the log to seq 3", "at 4 Nov 2026, 12:00 UTC: the log to seq 3"],
    ["until 2027-03-01T00:00:00.000Z.", "until 1 Mar 2027, 00:00 UTC."],
    // A day alone is left as it is: drawn as an end it would read a day too late.
    ["grant until 2026-12-31", "grant until 2026-12-31"],
    // A name that holds a date is a name, and a quotation is someone's words.
    ["cited notes/2026-11-01.md at abc", "cited notes/2026-11-01.md at abc"],
    ["from 2026-11-01-standup.md", "from 2026-11-01-standup.md"],
    ["session:2026-11-01T09:00:00Z#3", "session:2026-11-01T09:00:00Z#3"],
    [
      'topic "until 2026-11-01T09:00:00Z" from 2026-11-02T09:00:00Z',
      'topic "until 2026-11-01T09:00:00Z" from 2 Nov 2026, 09:00 UTC',
    ],
    ["no expiry", "no expiry"],
    ["", ""],
  ])("%s", (from, to) => {
    expect(humanText(from)).toBe(to);
    // Nothing of the sentence is lost: its parts are the sentence.
    expect(
      timedParts(from)
        .map((p) => ("time" in p ? p.time : p.text))
        .join(""),
    ).toBe(from);
  });

  test("a day that is none is as it was", () => {
    expect(humanDay("2026-11-03T08:30:00.000Z")).toBe("3 Nov 2026");
    expect(humanDay("2026-13-45T00:00:00Z")).toBe("2026-13-45T00:00:00Z");
    expect(humanText("until 2026-13-45T09:00:00Z")).toBe("until 2026-13-45T09:00:00Z UTC");
  });
});
