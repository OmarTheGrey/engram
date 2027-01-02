// Imported files read in work that grows with their length (card GV66): each
// reader gives what it gave with the patterns and loops this card replaced,
// kept here word for word as the oracle, on generated text. That no pattern
// grows faster than its text is scripts/test/patterns.test.ts's.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import { tempFolder } from "../../../scripts/test/temp.ts";
import { growthOfWork } from "../../core/test/helpers/list-work.ts";
import { type SourceInput, whatsapp } from "../src/index.ts";
import { textLines } from "../src/jsonl.ts";
import { attributes, ownText } from "../src/mail.ts";
import { claudeUserText } from "../src/readers/claude-code.ts";
import { mboxMessages } from "../src/readers/mbox.ts";
import { newPseudonyms, redact } from "../src/redact.ts";

const text = (pieces: readonly string[], maxLength: number) =>
  fc.array(fc.constantFrom(...pieces), { maxLength }).map((p) => p.join(""));
const input = (bytes: Uint8Array, path = "x.txt"): SourceInput =>
  ({ path, bytes, size: bytes.length, sha256: "0".repeat(64) }) as SourceInput;

const WROTE =
  /(?:^|\s)(?:wrote|schrieb|a écrit|escribió|ha scritto|schreef|skrev|kirjoitti|napisał)(?:\s.*)?\s?:\s*$/i;

describe("mail", () => {
  const LINE = [
    ...["wrote", "WROTE", "a écrit", "A ÉCRIT", "schrieb", "ha scritto", "Sam", "<s@x.org>", ":"],
    ...[":", " ", " ", " ", "\t", "\u00a0", "\u2028", "\r", "x", "wrote:", " wrote "],
  ];
  test("a line ends as an attribution where the pattern said so", () => {
    let said = 0;
    fc.assert(
      fc.property(text(LINE, 9), fc.boolean(), (s, closed) => {
        const l = closed ? `${s}:` : s;
        if (WROTE.test(l)) said++;
        expect(attributes(l), JSON.stringify(l)).toBe(WROTE.test(l));
      }),
      { seed: 66, numRuns: 60_000 },
    );
    expect(said).toBeGreaterThan(5_000);
  });

  test("the person's own words end at an attribution a quotation follows", () => {
    const quoteFollows = (lines: readonly string[], i: number) =>
      /^\s*>/.test(lines.slice(i + 1).find((l) => l.trim() !== "") ?? "");
    const LINES = ["Sam wrote:", "hello", "", "  ", "> quoted", "  > q", "\u00a0", "a wrote: b"];
    const lines = fc.array(fc.constantFrom(...LINES), { maxLength: 9 });
    fc.assert(
      fc.property(lines, (all) => {
        const cut = all.findIndex((l, i) => WROTE.test(l) && quoteFollows(all, i));
        const own = (cut === -1 ? all : all.slice(0, cut))
          .filter((l) => !/^\s*>/.test(l))
          .join("\n")
          .trim();
        expect(ownText(all.join("\n"))).toBe(own);
      }),
      { seed: 66, numRuns: 20_000 },
    );
  });
});

test("what a harness appends to a typed prompt is cut as the patterns cut it", () => {
  const TAGS = ["system-reminder", "ide_opened_file", "ide_selection", "post-tool-use-hook"];
  const before = (raw: string) => {
    let s = raw.trim();
    for (const re of [
      /<system-reminder>[\s\S]*?<\/system-reminder>/g,
      /<ide_opened_file>[\s\S]*?<\/ide_opened_file>/g,
      /<ide_selection>[\s\S]*?<\/ide_selection>/g,
      /<post-tool-use-hook>[\s\S]*?<\/post-tool-use-hook>/g,
    ])
      s = s.replace(re, "");
    return s.trim();
  };
  const PIECES = [...TAGS.flatMap((t) => [`<${t}>`, `</${t}>`]), "x", " ", "\n", "<", "$&"];
  fc.assert(
    fc.property(text(PIECES, 12), (s) => {
      const own = before(s);
      expect(claudeUserText(s)).toEqual(
        own === ""
          ? { kind: "injected", text: s.trim(), typed: false }
          : { kind: "prompt", text: own, typed: true },
      );
    }),
    { seed: 66, numRuns: 30_000 },
  );
});

test("a WhatsApp line is a message where the patterns said so, with its time, sender and text", () => {
  const TS = String.raw`\d{1,4}[.\-/]\d{1,2}[.\-/]\d{1,4}(?:,\s*|\s+)\d{1,2}[:.]\d{2}(?:[:.]\d{2})?\s*(?:[APap]\.?[Mm]\.?)?`;
  const SHAPES = [
    new RegExp(String.raw`^\[\s*(?<ts>${TS})\s*\]\s+(?<sender>[^:]{1,100}?):\s(?<text>.*)$`),
    new RegExp(String.raw`^(?<ts>${TS})\s+-\s+(?<sender>[^:]{1,100}?):\s(?<text>.*)$`),
  ];
  const part = (...of: string[]) => fc.constantFrom(...of);
  const line = fc
    .tuple(
      part("", "[", "[ ", " "),
      part("3/11/2026", "13-1-26", "3.11"),
      part(", ", " ", ",", "  ", ""),
      part("9:05", "9:05:10", "21.05", "9"),
      part("", " ", "  ", "\t", " "),
      part("", "AM", "p.m.", "P", "am "),
      part("", " ", "   "),
      part("]", "] ", "- ", " - ", "-", " "),
      part("Dana Lee", "  Sam", "Sa:m", ""),
      part(": ", ":", ":\t", " : "),
      part("hello", "", "a: b", "  "),
    )
    .map((p) => p.join(""));
  let messages = 0;
  fc.assert(
    fc.property(line, (l) => {
      const hit = SHAPES.map((re) => re.exec(l)?.groups).find((g) => g !== undefined);
      const { records } = whatsapp.read(input(Buffer.from(`${l}\n`)));
      if (hit === undefined || records.length === 0) {
        // A time that is no time of day is no message of either.
        expect(hit === undefined ? records : []).toEqual([]);
        return;
      }
      messages++;
      expect(records[0]?.author.id).toBe((hit.sender as string).trim());
      expect(records[0]?.text).toBe((hit.text as string).trim());
      const pm = /p/i.test(hit.ts as string);
      expect(records[0]?.ts?.slice(11, 13)).toMatch(pm ? /21/ : /09|21/);
    }),
    { seed: 66, numRuns: 60_000 },
  );
  expect(messages).toBeGreaterThan(1_000);
});

describe("identifiers in a text", () => {
  const hidden = (s: string) => redact(s, { ids: [] }, newPseudonyms());

  test("one inside another already found is no second one", () => {
    // The address is found first, so the handle within it and the number beside it are judged against it.
    const both = hidden("dana@x.org @sam_lee <@U0SAM|@1234567> 01001234567");
    expect(both.replaced).toBe(4);
    for (const gone of ["dana", "sam_lee", "U0SAM", "1234567"])
      expect(both.text).not.toContain(gone);
    expect(hidden("<@U0SAM|@1234567>").replaced).toBe(1);
  });

  test("a mention nothing closes is none, and one that closes is hidden whole", () => {
    // Ids too short to be a handle as well.
    const open = "<@U12|".repeat(50_000);
    const left = hidden(open);
    expect(left.replaced).toBe(0);
    expect(left.text === open).toBe(true);
    expect(hidden("<@U12|<@U34|> and <@U56|").text).toBe("[member-1] and <@U56|");
  });

  test("none is compared with every other", async () => {
    const work = await growthOfWork((n) => {
      const text = Array.from({ length: n }, (_, i) => `@handle_${i}`).join(" ");
      return () => {
        expect(hidden(text).replaced).toBe(n);
      };
    }, 200);
    expect(work.large).toBeLessThanOrEqual(4.5 * work.small + 400);
    expect(work.large).toBeLessThanOrEqual(30 * 800 + 400);
  });

  test("as many as a text holds are each found", () => {
    const handles = Array.from({ length: 3000 }, (_, i) => `@handle_${i}`);
    expect(hidden(handles.join(" ")).replaced).toBe(3000);
  });
});

describe("a line longer than the chunks a file is read in", () => {
  const dir = tempFolder("engram-gv66-");
  // Over two chunks of 1 MiB, with a character of two bytes on a boundary.
  const long = `${"x".repeat((1 << 20) - 1)}é${"y".repeat((1 << 20) + 5)}`;
  const file = (name: string, body: string): SourceInput => {
    const path = join(dir, name);
    writeFileSync(path, body);
    return {
      path,
      file: path,
      size: Buffer.byteLength(body),
      sha256: "0".repeat(64),
    } as SourceInput;
  };

  test("is one line of the text, the lines beside it whole", () => {
    const body = `\ufefffirst\r\n${long}\nlast`;
    const lines = [...textLines(file("a.txt", body))];
    expect(lines.map((l) => l.line)).toEqual(["first", long, "last"]);
    expect(lines.map((l) => l.whole)).toEqual([true, true, false]);
    expect([...textLines(input(Buffer.from(body)))]).toEqual(lines);
  });

  // What is split and joined for a line of k chunks: four times the line, four times the characters.
  test.each([
    ["the text", (at: SourceInput) => [...textLines(at)].length],
    ["a mailbox", (at: SourceInput) => [...mboxMessages(at)].length],
  ])("is read once by %s, chunk by chunk", (name, read) => {
    const [split, concat] = [String.prototype.split, Buffer.concat];
    let n = 0;
    String.prototype.split = function (this: string, ...args: unknown[]) {
      n += this.length;
      return (split as (...args: unknown[]) => string[]).apply(this, args);
    } as typeof split;
    Buffer.concat = (list, total) => {
      for (const b of list) n += b.length;
      return concat(list, total);
    };
    const count = (chunks: number) => {
      const at = file(`${name}${chunks}`, `From a@x.org now\n${"x".repeat(chunks << 20)}`);
      n = 0;
      expect(read(at)).toBeGreaterThan(0);
      return n;
    };
    try {
      const [small, large] = [count(2), count(8)];
      expect(large).toBeLessThanOrEqual(4.2 * small);
      expect(large).toBeLessThanOrEqual(4 * (8 << 20));
    } finally {
      String.prototype.split = split;
      Buffer.concat = concat;
    }
  });

  test("is one line of a mailbox's message", () => {
    const body = `From a@x.org now\nSubject: s\n\n${long}\n>From here\n\nFrom b@x.org now\nend`;
    const messages = [...mboxMessages(file("a.mbox", body))].map((m) => Buffer.from(m).toString());
    expect(messages).toEqual([`Subject: s\n\n${long}\nFrom here\n\n`, "end\n"]);
  });
});
