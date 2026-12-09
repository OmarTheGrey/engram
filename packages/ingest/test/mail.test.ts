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
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type OwnerIdentity, scan } from "@engram/core";
import { describe, expect, it } from "vitest";
import { REPO } from "../../cli/test/helpers.ts";
import {
  eml,
  ics,
  line,
  mbox,
  readSources,
  type SourceInput,
  signal,
  slack,
  stagePlan,
  telegram,
  whatsapp,
} from "../src/index.ts";
import { ownText } from "../src/mail.ts";
import {
  newPseudonyms,
  pseudonymRows,
  redact,
  stagedKey,
  thirdPartyIdentifiers,
} from "../src/redact.ts";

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

// Card TW47's review: the redactor reads every identifier pack, so a third
// party's Aadhaar or CPF in the person's own text becomes a pseudonym, in
// ASCII, fullwidth or Arabic-Indic digits alike (the redactor's NFKC fold),
// and the same digits with a wrong check digit are left as written.
describe("card TW47: the identifier packs reach the redactor", () => {
  it("pseudonymises an Aadhaar and a CPF whose check digits validate, in any digit script", () => {
    const t = newPseudonyms();
    expect(redact("Priya's Aadhaar is 2345 6789 0124.", DANA, t).text).toBe(
      "Priya's Aadhaar is [in-aadhaar-1].",
    );
    // The same number in fullwidth digits, and in Arabic-Indic digits: one pseudonym.
    expect(redact("again ２３４５ ６７８９ ０１２４", DANA, t).text).toBe("again [in-aadhaar-1]");
    expect(redact("and ٢٣٤٥ ٦٧٨٩ ٠١٢٤ too", DANA, t).text).toBe("and [in-aadhaar-1] too");
    expect(redact("Ana's CPF: ５２９.９８２.２４７-２５", DANA, t).text).toBe(
      "Ana's CPF: [br-cpf-1]",
    );
    expect(thirdPartyIdentifiers("CPF 529.982.247-25", DANA)).toBe(1);
  });

  it("leaves the same digits with a wrong check digit as written", () => {
    const t = newPseudonyms();
    expect(redact("ref 2345 6789 0123 and 529.982.247-26", DANA, t).text).toBe(
      "ref 2345 6789 0123 and 529.982.247-26",
    );
    expect(thirdPartyIdentifiers("ref 2345 6789 0123 and 529.982.247-26", DANA)).toBe(0);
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
    // The review fix pass: the event Sam organised and Dana accepted is
    // staged as her acceptance, its window and a count only.
    expect(own).toEqual([
      "Q4 review: walk through the budget sheet\nBring last quarter's numbers. Questions go to [email-1].",
      "Accepted a calendar event from 2026-11-06T10:00:00.000Z to 2026-11-06T10:30:00.000Z, with 1 attendee.",
      "Write the onboarding guide for new analysts",
    ]);
    const rows = (await plan([join(MAIL, "calendar.ics")])).rows;
    expect(rows[0]?.source.valid_from).toBe("2026-11-05T14:00:00.000Z");
    expect(rows[0]?.source.valid_to).toBe("2026-11-05T15:00:00.000Z");
    expect(rows[2]?.source.valid_from).toBe("2026-11-10T00:00:00.000Z");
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

// Card TW22's review fix pass: the crashes, the references that named third
// parties, the quote forms, the acceptance of another's event, and the
// pseudonym numbering across batches.
describe("card TW22 review fix pass: a message or event that will not parse is refused, never a crash", () => {
  const deep = () => {
    let body = "Content-Type: text/plain\n\nhello there, nested\n";
    for (let i = 0; i < 300; i++)
      body = `Content-Type: multipart/mixed; boundary="b${i}"\n\n--b${i}\n${body}--b${i}--\n`;
    return `From: dana@example.org\nDate: Tue, 03 Nov 2026 09:30:00 +0000\nMessage-ID: <deep@example.org>\nMIME-Version: 1.0\n${body}`;
  };

  it("refuses by name an EML nested more than 256 MIME levels deep", async () => {
    const dir = mkdtempSync(join(tmpdir(), "engram-tw22-"));
    try {
      writeFileSync(join(dir, "deep.eml"), deep());
      const read = await readSources([join(dir, "deep.eml")], ".");
      expect(read.results).toEqual([]);
      expect(read.refused[0]?.reason).toMatch(/eml: message does not parse.*256/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("skips and counts such a message in an mbox, and reads the rest", async () => {
    const dir = mkdtempSync(join(tmpdir(), "engram-tw22-"));
    try {
      const ok =
        "From: dana@example.org\nDate: Tue, 03 Nov 2026 10:00:00 +0000\nContent-Type: text/plain\n\nThe second message is read all the same.\n";
      writeFileSync(
        join(dir, "box.mbox"),
        `From dana@example.org Tue Nov  3 09:30:00 2026\n${deep()}\nFrom dana@example.org Tue Nov  3 10:00:00 2026\n${ok}`,
      );
      const read = await readSources([join(dir, "box.mbox")], ".");
      expect(read.refused).toEqual([]);
      expect(read.results[0]?.skipped).toBe(1);
      expect(read.results[0]?.records.map((r) => r.text)).toEqual([
        "The second message is read all the same.",
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("skips and counts an event whose DTSTART is not a date, and reads the rest", async () => {
    const dir = mkdtempSync(join(tmpdir(), "engram-tw22-"));
    try {
      writeFileSync(
        join(dir, "bad.ics"),
        [
          "BEGIN:VCALENDAR",
          "VERSION:2.0",
          "BEGIN:VEVENT",
          "UID:bad@example.org",
          "DTSTART:notadate",
          "SUMMARY:Never read",
          "END:VEVENT",
          "BEGIN:VEVENT",
          "UID:good@example.org",
          "DTSTART:20261105T140000Z",
          "DTEND:20261105T150000Z",
          "SUMMARY:Plan the onboarding guide",
          "END:VEVENT",
          "END:VCALENDAR",
          "",
        ].join("\r\n"),
      );
      const read = await readSources([join(dir, "bad.ics")], ".");
      expect(read.refused).toEqual([]);
      expect(read.results[0]?.skipped).toBe(1);
      expect(read.results[0]?.records.map((r) => r.text)).toEqual(["Plan the onboarding guide"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("card TW22 review fix pass: a reference names no third party", () => {
  it("names a chat file by its short hash, and counts an identifier in a reference", async () => {
    const dir = mkdtempSync(join(tmpdir(), "engram-tw22-"));
    try {
      const named = join(dir, "WhatsApp Chat with +20 100 999 8888.txt");
      cpSync(join(MAIL, "whatsapp/chat.txt"), named);
      const p = await plan([named]);
      expect(p.rows.length).toBeGreaterThan(0);
      for (const r of p.rows) {
        expect(r.source.ref).not.toContain("+20");
        expect(r.source.ref).not.toContain("999 8888");
        expect(r.source.ref).toMatch(/#file:h-[0-9a-f]{12}\/line:\d+$/);
      }
      expect(p.third_party.in_grantable).toBe(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("names a Telegram chat by its id's short hash", async () => {
    const p = await plan([join(MAIL, "telegram")]);
    for (const r of p.rows) {
      expect(r.source.ref).not.toContain("chat:2002");
      expect(r.source.ref).toMatch(/\/chat:h-[0-9a-f]{12}\/message:\d+$/);
    }
  });

  it("counts a third party's identifier left in a grantable row's reference", () => {
    const read = {
      results: [
        {
          reader: "whatsapp" as const,
          path: "x",
          version: "v",
          skipped: 0,
          records: [
            {
              source: "whatsapp" as const,
              record_id: "1",
              author: { role: "person" as const, id: "Dana Lee", typed: true },
              kind: "message" as const,
              ts: AT,
              text: "The review notes are in the shared folder.",
              sha256: "0".repeat(64),
              locator: "file:Chat with lee.park@example.com/line:1",
            },
          ],
        },
      ],
      refused: [],
      skipped: [],
      bounded: [],
    };
    expect(stagePlan(read, options("b1")).third_party.in_grantable).toBe(1);
  });
});

describe("card TW22 review fix pass: quote forms", () => {
  it("cuts a German, a French and a bare attribution, indented or wrapped", () => {
    expect(
      ownText(
        "Danke, passt.\n\nAm Mo., 2. Nov. 2026 um 10:00 Uhr schrieb Sam Lee <\nsam@example.net>:\n> Alt\n",
      ),
    ).toBe("Danke, passt.");
    expect(
      ownText(
        "Parfait.\n\nLe lun. 2 nov. 2026 à 10:00, Sam Lee <sam@example.net> a écrit :\n> Ancien\n",
      ),
    ).toBe("Parfait.");
    expect(ownText("Fine by me.\n\nSam Lee wrote:\n> old words\n")).toBe("Fine by me.");
    expect(ownText("Fine.\n  On Mon, Nov 2, 2026, Sam Lee wrote:\n  > old\n")).toBe("Fine.");
    expect(
      ownText(
        "Agreed.\nOn Mon, Nov 2, 2026 at\n10:00 AM Sam\nLee\n<sam@example.net>\nwrote:\n> old\n",
      ),
    ).toBe("Agreed.");
  });

  it("cuts a French and a German Outlook block and the German separator", () => {
    expect(
      ownText(
        "Merci.\n\nDe : Sam Lee <sam@example.net>\nEnvoyé : lundi 2 novembre 2026 10:00\nÀ : Dana\n\nancien",
      ),
    ).toBe("Merci.");
    expect(ownText("Danke.\n-----Ursprüngliche Nachricht-----\nVon: Sam\nalt")).toBe("Danke.");
    expect(ownText("Danke.\nVon: Sam Lee\nGesendet: Montag\nAn: Dana\nalt")).toBe("Danke.");
  });

  it("keeps a line ending in wrote: when no quotation follows it", () => {
    expect(ownText("Here is what I wrote:\nthe plan stays.")).toBe(
      "Here is what I wrote:\nthe plan stays.",
    );
  });

  it("stages only the person's words from a localised Outlook mailbox", async () => {
    const own = contents(await plan([join(MAIL, "outlook-localised.mbox")]));
    expect(own).toEqual([
      "Danke, das Budget bleibt wie besprochen. Ich schicke die Tabelle bis Mittwoch.",
      "Merci, je confirme la revue jeudi à dix heures.",
      "Passt, Donnerstag um zehn ist gut.",
      "Parfait, je réserve la salle pour jeudi.",
    ]);
  });
});

describe("card TW22 review fix pass: an event the person accepted", () => {
  it("stages her acceptance of another's event as hers: its window and a count, none of the organiser's words", async () => {
    const p = await plan([join(MAIL, "calendar.ics")]);
    const accepted = p.rows.find((r) => r.record.locator.endsWith("/accepted"));
    expect(accepted?.source.provenance.kind).toBe("import");
    expect(accepted?.source.content).toBe(
      "Accepted a calendar event from 2026-11-06T10:00:00.000Z to 2026-11-06T10:30:00.000Z, with 1 attendee.",
    );
    expect(accepted?.source.valid_from).toBe("2026-11-06T10:00:00.000Z");
    expect(accepted?.source.valid_to).toBe("2026-11-06T10:30:00.000Z");
    expect(String(accepted?.source.content)).not.toContain("Vendor");
    for (const r of p.rows) expect(r.record).not.toHaveProperty("accepted_by");
  });
});

describe("card TW22 review fix pass: pseudonyms across batches", () => {
  it("does not stage a paragraph twice when a later batch numbers its parties differently", async () => {
    const read = await readSources([join(MAIL, "thread.mbox")], ".");
    const first = stagePlan(read, options("b1"));
    const already = new Set(first.rows.map((r) => stagedKey(r.source.content as string)));
    const table = newPseudonyms();
    redact("first seen: someone@example.com, +1 202 555 0175", DANA, table);
    const second = stagePlan(read, { ...options("b2"), already, pseudonyms: table });
    expect(second.rows.filter((r) => r.source.provenance.kind === "import")).toEqual([]);
    expect(second.skipped.already_staged).toBe(first.rows.length);
  });

  it("fills the caller's table, which names each pseudonym's identifier for the person alone", async () => {
    const table = newPseudonyms();
    stagePlan(await readSources([join(MAIL, "thread.mbox")], "."), {
      ...options("b1"),
      pseudonyms: table,
    });
    expect(pseudonymRows(table)).toEqual([
      ["[phone-1]", "+44 20 7946 0958"],
      ["[email-1]", "lee.park@example.com"],
    ]);
  });
});

describe("card TW22 review fix pass: LINE and Signal exports ported from Doppelganger", () => {
  it("reads a LINE export by the person's display name: a quoted message over lines, no sticker or notice", async () => {
    const p = await plan([join(MAIL, "line/chat.txt")]);
    expect(contents(p)).toEqual([
      "Lee's desk number is [phone-1], call before the Q4 review.",
      "The review notes are in the shared folder.\nThe second line belongs to the same message.",
    ]);
    expect(p.rows[1]?.source.valid_from).toBe("2026-11-03T20:07:00.000Z");
    expect(p.skipped.received).toBe(1);
    expect(p.third_party.in_grantable).toBe(0);
    for (const r of p.rows) expect(r.source.ref).toMatch(/\/line\/sha256:[0-9a-f]{64}#file:h-/);
  });

  it("refuses a LINE header with no message under it", async () => {
    const read = await readSources([join(MAIL, "unknown/line-empty.txt")], ".");
    expect(read.results).toEqual([]);
    expect(read.refused[0]?.reason).toMatch(/line: .*no message line/);
  });

  it("reads a Signal export: the account holder's own messages, a mention made [member], no sticker", async () => {
    const p = await plan([join(MAIL, "signal")]);
    expect(contents(p)).toEqual([
      "Please send the vendor contract to [email-1] before Thursday.",
      "Thanks [member], the review stays on Thursday.",
    ]);
    expect(p.skipped.received).toBe(1);
    const withIt = await plan([join(MAIL, "signal")], true);
    expect(contents(withIt, "external")).toEqual(["Sure, call me on [phone-1] if needed."]);
    const read = await readSources([join(MAIL, "signal")], ".");
    const others = read.results.flatMap((r) => r.records).filter((r) => r.author.id !== null);
    for (const r of others) expect(r.author.id ?? "").toMatch(/^recipient:\d+$/);
  });

  it("refuses a Signal export of a version it does not know", async () => {
    const read = await readSources([join(MAIL, "unknown/signal-v2")], ".");
    expect(read.results).toEqual([]);
    expect(read.refused[0]?.reason).toMatch(/signal: .*version 2/);
  });

  it("lets no third party's identifier from them reach a grantable row", async () => {
    for (const received of [false, true]) {
      const p = await plan([join(MAIL, "line/chat.txt"), join(MAIL, "signal")], received);
      expect(p.third_party.seen).toBeGreaterThanOrEqual(3);
      expect(p.third_party.in_grantable).toBe(0);
    }
  });

  it("tells LINE and Signal apart from the other chat readers by their bytes", () => {
    const at = (text: string): SourceInput => ({
      path: "x",
      size: text.length,
      mtime: null,
      sha256: "0".repeat(64),
      bytes: new TextEncoder().encode(text),
    });
    const lineText = "[LINE] Chat history with Sam\n2026/11/03 Tue\n09:16\tDana\thi\n";
    const signalText = '{"version":"1","backupTimeMs":"1"}\n{"recipient":{"id":"1","self":{}}}\n';
    expect(line.recognises(at(lineText))).toBe(true);
    expect(signal.recognises(at(signalText))).toBe(true);
    for (const r of [mbox, eml, ics, slack, telegram, whatsapp, signal])
      expect(r.recognises(at(lineText)), r.name).toBe(false);
    for (const r of [mbox, eml, ics, slack, telegram, whatsapp, line])
      expect(r.recognises(at(signalText)), r.name).toBe(false);
  });
});
