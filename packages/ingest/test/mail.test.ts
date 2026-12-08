// Card TW22's acceptance test: mail (mbox and EML), calendar (ICS) and chat
// exports (Slack, and the Telegram and WhatsApp parsers ported from
// Doppelganger) over the synthetic fixtures in fixtures/ingest/mail (every
// record invented, AGENTS.md rule 12). Only the person's own words are
// staged: the person's paragraph of a mail is an `import` candidate, its
// quoted reply and its "On ... wrote:" block are not; a third party's address
// and phone number inside the person's text become the same pseudonym every
// time within the batch; an attendee list is reduced to a count; received
// mail and other people's messages are staged only when asked, and then only
// as `external`; a Slack message whose `user` is not one of the person's ids
// is not the person's. The count the plan names: third-party identifiers
// seen, against third-party identifiers reaching an item that can be
// granted, which is zero. No network, no model, no log.
import { join } from "node:path";
import { type OwnerIdentity, scan } from "@engram/core";
import { describe, expect, it } from "vitest";
import { REPO } from "../../cli/test/helpers.ts";
import {
  eml,
  ics,
  mbox,
  readSources,
  type SourceInput,
  slack,
  stagePlan,
  telegram,
  whatsapp,
} from "../src/index.ts";
import { ownText } from "../src/mail.ts";
import { newPseudonyms, redact, thirdPartyIdentifiers } from "../src/redact.ts";

const MAIL = join(REPO, "fixtures/ingest/mail");
const AT = "2026-11-20T12:00:00.000Z";
/** The person: her address, her Slack member id and her WhatsApp display name. */
const DANA: OwnerIdentity = { ids: ["dana@example.org", "U0DANA", "Dana Lee"] };

/** Every third party's identifier the fixtures hold. */
const THIRD = [
  "lee.park@example.com",
  "sam@example.net",
  "+44 20 7946 0958",
  "+1 415 555 0134",
  "U0SAM",
];

const options = (batch: string, includeReceived = false) => ({
  identity: DANA,
  batch,
  at: AT,
  minChars: 12,
  confidence: 0.7,
  already: new Set<string>(),
  allowOutside: false,
  includeReceived,
});

const plan = async (paths: string[], includeReceived = false) =>
  stagePlan(await readSources(paths, "."), options("b1", includeReceived));

const contents = (p: Awaited<ReturnType<typeof plan>>, kind = "import") =>
  p.rows.filter((r) => r.source.provenance.kind === kind).map((r) => r.source.content as string);

describe("card TW22: the person's own mail is staged and nothing else", () => {
  it("stages the person's paragraph as an import candidate and not the quoted reply", async () => {
    const p = await plan([join(MAIL, "thread.mbox"), join(MAIL, "note.eml")]);
    const own = contents(p);
    expect(own).toHaveLength(3);
    expect(own[0]).toMatch(/^Let's move the Q4 review to Thursday\./);
    expect(own[2]).toBe(
      "Please send the budget sheet before the Q4 review on Thursday. If the numbers changed, Sam can check them at [email-2].",
    );
    for (const r of p.rows) {
      expect(r.source.status).toBe("candidate");
      expect(r.source.class).toBe("semantic");
      expect(r.source.ref).toMatch(/^ingest:b1\/(mbox|eml)\/sha256:[0-9a-f]{64}#file:/);
    }
    const all = own.join("\n");
    for (const quoted of [
      "wrote:",
      "Can we meet Wednesday",
      "Here is the draft",
      "Original Message",
      "Reach me on",
      "Dana Lee\n",
      "out of the office",
    ])
      expect(all).not.toContain(quoted);
  });

  it("strips the quoted reply, the attribution, the signature and an Outlook block", () => {
    expect(
      ownText(
        "Thanks.\n\nOn Wed, Nov 4, 2026 at 6:00 PM Lee Park\n<lee@example.com> wrote:\n> old\n",
      ),
    ).toBe("Thanks.");
    expect(ownText("Yes.\n> quoted\nNo.")).toBe("Yes.\nNo.");
    expect(ownText("Done.\n-- \nDana\n+44 20 7946 0000")).toBe("Done.");
    expect(ownText("Fine.\n-----Original Message-----\nFrom: x\nold")).toBe("Fine.");
    expect(ownText("Fine.\n________________________________\nFrom: x\nSent: y\nold")).toBe("Fine.");
    expect(ownText("Fine.\nFrom: Sam <sam@example.net>\nSent: Tuesday\nTo: Dana\nold")).toBe(
      "Fine.",
    );
  });

  it("unescapes an mboxrd >From line and reads a QP soft line break", async () => {
    const own = contents(await plan([join(MAIL, "thread.mbox"), join(MAIL, "note.eml")]));
    expect(own[1]).toContain("\nFrom now on I will send the agenda a day ahead.");
    expect(own[2]).toContain("If the numbers changed,");
  });

  it("does not stage received mail unless asked, and then only as external", async () => {
    const without = await plan([join(MAIL, "thread.mbox")]);
    expect(contents(without, "external")).toEqual([]);
    expect(without.skipped.received).toBeGreaterThan(0);
    const withIt = await plan([join(MAIL, "thread.mbox")], true);
    expect(contents(withIt, "external")).toEqual([
      "Thursday works for me. Reach me on [phone-2] if anything changes.",
    ]);
    // An auto-reply sent from the person's address is not typed by her.
    expect(contents(withIt).join("\n")).not.toContain("out of the office");
  });
});

describe("card TW22: third parties' identifiers become stable pseudonyms", () => {
  it("gives a third party's address and phone the same pseudonym every time within the batch", async () => {
    const own = contents(await plan([join(MAIL, "thread.mbox"), join(MAIL, "note.eml")]));
    expect(own[0]).toBe(
      "Let's move the Q4 review to Thursday. Lee knows the budget best: call Lee on [phone-1] or write to [email-1] before then.",
    );
    expect(own[1]).toContain("I copied [email-1] so the budget sheet arrives first.");
  });

  it("starts a fresh table per batch and names the person herself as [me]", () => {
    const a = newPseudonyms();
    expect(redact("write to lee.park@example.com or dana@example.org", DANA, a).text).toBe(
      "write to [email-1] or [me]",
    );
    expect(redact("again lee.park@example.com", DANA, a).text).toBe("again [email-1]");
    expect(redact("<@U0SAM> and <@U0DANA>", DANA, a).text).toBe("[member-1] and [me]");
    const b = newPseudonyms();
    expect(redact("sam@example.net", DANA, b).text).toBe("[email-1]");
  });

  it("leaves no pseudonym a guard rule would match", () => {
    const t = redact("lee.park@example.com +44 20 7946 0958 <@U0SAM>", DANA, newPseudonyms());
    expect(scan(t.text, new Set(["pii"]))).toEqual([]);
    expect(thirdPartyIdentifiers(t.text, DANA)).toBe(0);
  });
});

describe("card TW22: a calendar's events, attendees counted", () => {
  it("reads events the person organised as hers, with their window, the attendees as a count", async () => {
    const read = await readSources([join(MAIL, "calendar.ics")], ".");
    const records = read.results[0]?.records ?? [];
    const review = records.find((r) => r.text.startsWith("Q4 review"));
    expect(review).toMatchObject({
      author: { role: "person", id: "dana@example.org", typed: true },
      kind: "event",
      ts: "2026-11-05T14:00:00.000Z",
      valid_to: "2026-11-05T15:00:00.000Z",
      attendees: 3,
    });
    for (const r of records) {
      expect(r.text).not.toContain("sam@example.net");
      expect(r.text).not.toContain("mailto:");
    }
    const own = contents(await plan([join(MAIL, "calendar.ics")]));
    expect(own).toEqual([
      "Q4 review: walk through the budget sheet\nBring last quarter's numbers. Questions go to [email-1].",
      "Write the onboarding guide for new analysts",
    ]);
    const rows = (await plan([join(MAIL, "calendar.ics")])).rows;
    expect(rows[0]?.source.valid_from).toBe("2026-11-05T14:00:00.000Z");
    expect(rows[0]?.source.valid_to).toBe("2026-11-05T15:00:00.000Z");
    expect(rows[1]?.source.valid_from).toBe("2026-11-10T00:00:00.000Z");
  });

  it("reads an event another person organised as theirs: external only when asked", async () => {
    expect(contents(await plan([join(MAIL, "calendar.ics")]), "external")).toEqual([]);
    expect(contents(await plan([join(MAIL, "calendar.ics")], true), "external")).toEqual([
      "Vendor call with the procurement team",
    ]);
  });

  it("refuses a calendar that is not iCalendar 2.0", async () => {
    const read = await readSources([join(MAIL, "unknown/calendar-v1.ics")], ".");
    expect(read.results).toEqual([]);
    expect(read.refused[0]?.reason).toMatch(/ics: .*VERSION 1\.0/);
  });
});

describe("card TW22: a Slack export", () => {
  it("stages the person's messages by her member id, quotes stripped, and not another member's", async () => {
    const p = await plan([join(MAIL, "slack")]);
    expect(contents(p)).toEqual([
      "Moving the Q4 review to Thursday, [member-1] please loop in Lee on [phone-1].",
      "Great, I will send the agenda & the budget sheet tomorrow.",
    ]);
    const read = await readSources([join(MAIL, "slack")], ".");
    expect(read.refused).toEqual([]);
    const sam = read.results
      .flatMap((r) => r.records)
      .find((r) => r.author.id === "U0SAM" && r.kind === "message");
    expect(sam).toBeDefined();
    expect(contents(await plan([join(MAIL, "slack")], true), "external")).toEqual([
      "Works for me, my number is [phone-2]",
    ]);
  });

  it("refuses a day file holding a message subtype it does not know", async () => {
    const read = await readSources([join(MAIL, "unknown/slack-day.json")], ".");
    expect(read.results).toEqual([]);
    expect(read.refused[0]?.reason).toMatch(/slack: .*a_subtype_from_the_future/);
  });
});

describe("card TW22: chat exports ported from Doppelganger", () => {
  it("reads a Telegram export: the account holder's typed messages, not a forward or a service message", async () => {
    expect(contents(await plan([join(MAIL, "telegram")]))).toEqual([
      "Can you send the vendor contract to [email-1] today?",
      "Thanks, the review stays on Thursday.",
    ]);
  });

  it("reads a WhatsApp export by the person's display name, joining continuation lines", async () => {
    expect(contents(await plan([join(MAIL, "whatsapp/chat.txt")]))).toEqual([
      "Lee's new number is [phone-1], please save it before the Q4 review.",
      "The review notes are in the shared folder.\nThe second line belongs to the same message.",
    ]);
  });
});

describe("card TW22: the count the plan names", () => {
  it("sees third parties' identifiers and lets none reach an item that can be granted", async () => {
    const everything = [
      join(MAIL, "thread.mbox"),
      join(MAIL, "note.eml"),
      join(MAIL, "calendar.ics"),
      join(MAIL, "slack"),
      join(MAIL, "telegram"),
      join(MAIL, "whatsapp/chat.txt"),
    ];
    for (const received of [false, true]) {
      const p = await plan(everything, received);
      expect(p.third_party.seen).toBeGreaterThanOrEqual(8);
      expect(p.third_party.in_grantable).toBe(0);
      const grantable = contents(p).join("\n");
      for (const id of THIRD) expect(grantable).not.toContain(id);
      expect(thirdPartyIdentifiers(grantable, DANA)).toBe(0);
    }
  });
});

describe("card TW22: each reader recognises its own shape only", () => {
  const input = (text: string, path: string): SourceInput => ({
    path,
    size: text.length,
    mtime: null,
    sha256: "0".repeat(64),
    bytes: new TextEncoder().encode(text),
  });
  it("tells mbox, EML, ICS, Slack, Telegram and WhatsApp apart by their bytes", () => {
    const shapes: [string, string][] = [
      ["From a@b.c Tue Nov  3 09:30:00 2026\nFrom: a@b.c\n\nhi\n", "mbox"],
      ["From: a@b.c\nDate: Tue, 03 Nov 2026 09:30:00 +0000\n\nhi\n", "eml"],
      ["BEGIN:VCALENDAR\nVERSION:2.0\nEND:VCALENDAR\n", "ics"],
      ['[{"type":"message","user":"U1","text":"hi","ts":"1.0"}]', "slack"],
      ['{"personal_information":{"user_id":1},"chats":{"list":[]}}', "telegram"],
      ["03/11/2026, 09:16 - Dana Lee: hi\n", "whatsapp"],
    ];
    const readers = { mbox, eml, ics, slack, telegram, whatsapp };
    for (const [text, name] of shapes)
      for (const [other, reader] of Object.entries(readers))
        expect(reader.recognises(input(text, "x")), `${other} on ${name}`).toBe(other === name);
  });
});
