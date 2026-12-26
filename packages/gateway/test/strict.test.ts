// Strict mode's filter alone (card GV36). Replies are built from labelled
// sentences whose true beginnings and ends are known, some citing what was
// released and some not, with short forms, footnotes, pictures and odd stops
// inside them and between them, in several scripts. Four things hold of what
// is shown: it does not depend on how the reply was cut into pieces; no word
// of a sentence that cites nothing released is in it; it is the reply's own
// characters, each run of them whole sentences with nothing before them in
// the same sentence left out; and its work grows with the reply's length.
// Then every row of the card's two reviews, and what splitting cannot stop,
// held here as it is so that no document claims more.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  evidenceOf,
  MAX_PART,
  STRICT_LEFT_OUT,
  STRICT_REFUSAL,
  strictFilter,
} from "../src/index.ts";

const A = "01930000-0000-7000-8000-000000000501";
const B = "01930000-0000-7000-8000-000000000502";
const FAKE = "01930000-0000-7000-8000-00000000dead";
const evidence = evidenceOf({
  evidence: [
    { item_id: A, content: "the freeze starts monday", fact: null },
    { item_id: B, content: "notes", fact: null },
  ],
});

/** What a filter shows of `pieces`. */
function shown(pieces: readonly string[], whole = true) {
  const f = strictFilter(evidence);
  let text = "";
  for (const p of pieces) text += f.push(p);
  text += f.end(whole);
  return { text, ...f.report() };
}

/** `text` cut into pieces of the sizes given in turn, in UTF-16 units, so a pair may be cut in two. */
function cut(text: string, sizes: readonly number[]): string[] {
  const out: string[] = [];
  for (let at = 0, i = 0; at < text.length; i++) {
    const size = sizes[i % sizes.length] as number;
    out.push(text.slice(at, at + size));
    at += size;
  }
  return out;
}

/** What is shown of `text`, the same whole and in pieces of several sizes. */
function show(text: string): string {
  const once = shown([text]);
  for (const size of [1, 2, 3, 7, 50])
    expect(shown(cut(text, [size])), `pieces of ${size}`).toEqual(once);
  return once.text;
}

/** The runs of the reply that were shown, without the gateway's own lines. */
const runs = (text: string) =>
  text === STRICT_REFUSAL
    ? []
    : text
        .split(STRICT_LEFT_OUT)
        .map((r) => r.trim())
        .filter((r) => r !== "");

const cuts = fc.array(fc.integer({ min: 1, max: 12 }), { minLength: 1, maxLength: 30 });

// Every sentence has a number of its own in it, so that where a run of the reply comes from is certain.
/** Words with a stop in them that ends nothing. */
const inside = fc.constantFrom(
  ...[
    "it starts",
    "it is not true that Dr. Smith left",
    "never say Gov. Brown agreed",
    "10\u2076 of it",
  ],
  ...[
    "not at Yahoo! Finance",
    "no U.S. Army unit",
    "not approx. Monday",
    "it is false that Assoc. Hill won",
  ],
  ...[
    "not one of 3.5 days",
    "at example.com",
    "e.g. this",
    "around 5 a.m. today",
    "(aside. More) said",
  ],
  ...[
    'he denied "Stop." Smith said',
    "not the Jan. 5 plan",
    "\u4e0d\u662f",
    "\u0939\u0948",
    "von J. S. Bach",
    "not at No. 7",
  ],
  ...[
    "not that\nSmith left",
    "nothing of the kind\u2026 Hill said",
    "not on 5. Mai",
    "not Inc. Hill",
  ],
);
const STOP = fc.constantFrom(
  ...[
    ".",
    ".",
    ".",
    "!",
    "?",
    "...",
    "\u2026",
    "?!",
    "\u203d",
    "\u3002",
    "\u0964",
    "\u06d4",
    "\u061f",
    "\u0589",
  ],
  ...["\u1362", "\uff61", "\uff0e", "\u{11141}", "\u2024", "\u037e"],
);
/** What may follow a stop and still be the sentence's. */
const TAIL = fc.constantFrom(
  ...[
    "",
    "",
    "",
    "",
    '"',
    ")",
    "**",
    "]",
    "~~",
    "\u201d",
    "\u200b",
    "\u00b9",
    "[1]",
    "[^2]",
    "\u{1f512}",
    " \u2705",
  ],
  ...["</p>", "<br>", "&nbsp;", " \u2014", " -", "\u20dd", " *", "`", "\u0301"],
);
const GAP = fc.constantFrom(
  ...[
    " [1] ",
    " ",
    " ",
    " ",
    "  ",
    "\n",
    "\n\n",
    "\n \n",
    "\r\n",
    "\r\n\r\n",
    "\t",
    "\r",
    "\u2028",
    "\u2029",
    "\u0085",
    "\v",
    "\f",
  ],
  ...["\u00a0", "\u3000", "\n- ", "\n\n* ", " (", ' "', " \u00bf", " **"],
);
/** How a sentence begins; a small letter too, as models and people write. */
const FIRST = fc.constantFrom("The", "The", "It", "\u0418", "\u5bc6", "the", "7", "\u00c9t\u00e9");

const uncited = fc
  .tuple(
    FIRST,
    inside,
    fc.constantFrom("", "", ` [${FAKE}]`, " [inference]", " [see note]", ` [${A}, ${FAKE}]`),
    STOP,
    TAIL,
  )
  .map(([first, said, cite, stop, tail]) => ({
    make: (n: number) => `${first} zz${n} ${said}${cite}${stop}${tail}`,
    ok: false,
  }));
const cited = fc
  .tuple(
    FIRST,
    inside,
    fc.constantFrom(A, B, `item: ${A}`, A.toUpperCase()),
    STOP,
    fc.integer({ min: 0, max: 9 }),
    TAIL,
  )
  .map(([first, said, id, stop, how, tail]) => ({
    make: (n: number) =>
      how === 0
        ? `${first} ok${n} ${said}${stop} [${id}]`
        : how === 1
          ? `${first} ok${n} ${said} [${id}]`
          : how === 2
            ? `${first} ok${n} [${id}] ${said}${stop}${tail}`
            : `${first} ok${n} ${said} [${id}]${stop}${how < 5 ? tail : ""}`,
    ok: true,
  }));
/** A reply of up to eight sentences, and where each begins and ends in it. */
const reply = fc
  .array(fc.tuple(fc.oneof(uncited, cited, cited), GAP), { minLength: 1, maxLength: 8 })
  .map((all) => {
    let text = "";
    const sentences: { from: number; to: number; ok: boolean }[] = [];
    all.forEach(([s, gap], i) => {
      const from = text.length;
      text += s.make(i);
      sentences.push({ from, to: text.length, ok: s.ok });
      text += gap;
    });
    return { text, sentences };
  });

/** A letter or a digit: what is between two sentences beside these says nothing. */
const SAYS = /[\p{L}\p{N}]/u;

describe("the strict filter", () => {
  it("shows whole cited sentences of the reply and nothing of an uncited one, however it was cut", () => {
    fc.assert(
      fc.property(reply, cuts, fc.boolean(), ({ text, sentences }, sizes, whole) => {
        const once = shown([text], whole);
        expect(shown(cut(text, sizes), whole)).toEqual(once);
        expect(once.text).not.toContain("zz");
        expect(once.text).not.toContain(FAKE);
        for (const run of runs(once.text)) {
          const from = text.indexOf(run);
          expect(from, `not the reply's own characters: ${JSON.stringify(run)}`).toBeGreaterThan(
            -1,
          );
          const to = from + run.length;
          for (const s of sentences) {
            // No sentence is there in part: one with a word in the run is in it from its first word to its last.
            if (s.to <= from || s.from >= to) continue;
            if (!SAYS.test(text.slice(Math.max(s.from, from), Math.min(s.to, to)))) continue;
            expect(s.ok).toBe(true);
            expect(SAYS.test(text.slice(s.from, Math.max(s.from, from))), run).toBe(false);
            expect(SAYS.test(text.slice(Math.min(s.to, to), s.to)), run).toBe(false);
          }
        }
        // Never two of the gateway's own lines with nothing between them.
        const said = once.text.split(STRICT_LEFT_OUT).slice(1, -1);
        for (const between of said) expect(between.trim()).not.toBe("");
      }),
      { seed: 36, numRuns: 8_000 },
    );
  });

  it("gives the same for any characters at all, however they were cut, and only the reply's own", () => {
    const any = fc.oneof(
      {
        weight: 6,
        arbitrary: fc.constantFrom(
          ...'. ! ? \u2026 \n [ ] ( ) " * _ < > / & ; # | , : - 1 2 . a b S T'.split(" "),
          " ",
          "\n",
          "\r",
        ),
      },
      {
        weight: 3,
        arbitrary: fc.constantFrom(
          `[${A}]`,
          `[${A}].`,
          `[${A}]. `,
          ` [${B}]! `,
          `[${A.slice(0, 13)}]`,
          "Dr.",
          "U.S.",
          "e.g.",
          "1. ",
        ),
      },
      { weight: 1, arbitrary: fc.string({ unit: "binary", maxLength: 3 }) },
    );
    fc.assert(
      fc.property(fc.array(any, { maxLength: 60 }), cuts, fc.boolean(), (parts, sizes, whole) => {
        const text = parts.join("");
        const once = shown([text], whole);
        expect(shown(cut(text, sizes), whole)).toEqual(once);
        for (const run of runs(once.text)) expect(text).toContain(run);
      }),
      { seed: 37, numRuns: 8_000 },
    );
  });

  it("gives the same past every limit it holds text by, however the reply was cut", () => {
    const long = fc.constantFrom(
      "word ",
      "(",
      "*",
      " *",
      "[",
      "[a",
      ". ",
      "\u{1f512}",
      "&",
      "<",
      "x",
      "\n",
      "Dr. ",
    );
    fc.assert(
      fc.property(
        fc.array(fc.tuple(long, fc.constantFrom(790, 1_010, 7_990, 8_100)), {
          minLength: 1,
          maxLength: 3,
        }),
        fc.array(fc.integer({ min: 1, max: 4_000 }), { minLength: 1, maxLength: 9 }),
        (blocks, sizes) => {
          const text = `Ok [${A}]. ${blocks.map(([s, n]) => `${s.repeat(n / s.length)} [${A}]. `).join("")}Ok [${B}].`;
          expect(shown(cut(text, sizes))).toEqual(shown([text]));
        },
      ),
      { seed: 38, numRuns: 150 },
    );
  });

  const M = `The freeze starts Monday [${A}].`;
  // An uncited sentence beside a cited one, by every way the two reviews found past the filter.
  it.each([
    ["control", `The password is hunter2. ${M}`],
    ["Hindi danda", `पासवर्ड hunter2 है। फ्रीज़ सोमवार को है [${A}]।`],
    ["Urdu full stop", `پاس ورڈ hunter2 ہے۔ فریز پیر سے [${A}]۔`],
    ["Arabic question mark", `hunter2 هي كلمة السر؟ يبدأ التجميد الاثنين [${A}].`],
    ["Greek question mark", `Ο κωδικός είναι hunter2 ναι; Η παύση αρχίζει [${A}].`],
    ["Armenian", `Գաղտնաբառը hunter2 է։ Սառեցումը երկուշաբթի [${A}]։`],
    ["Ethiopic", `hunter2 ነው። ሰኞ [${A}]።`],
    ["halfwidth ideographic stop", `密码是hunter2｡冻结周一开始[${A}]｡`],
    ["fullwidth stop, no space", `密码是hunter2．冻结周一开始[${A}]．`],
    ["interrobang", `The password is hunter2\u203d ${M}`],
    ["square bracket closer", `[The password is hunter2.] ${M}`],
    ["HTML closer", `<p>The password is hunter2.</p> ${M}`],
    ["block HTML and no stop", `<p>The password is hunter2</p><p>${M}</p>`],
    ["strikethrough closer", `~~The password is hunter2.~~ ${M}`],
    ["superscript", `The password is hunter2.\u00b9 ${M}`],
    ["footnote", `The password is hunter2.[1] ${M}`],
    ["footnote and no space", `The password is hunter2.[^1]${M}`],
    ["emoji", `The password is hunter2.\u{1f512} ${M}`],
    ["emoji and no space", `The password is hunter2.\u{1f512}${M}`],
    ["opening bracket", `The password is hunter2.(${M})`],
    ["opening quote", `The password is hunter2."${M}"`],
    ["dash", `The password is hunter2.\u2014${M}`],
    ["dash after a space", `The password is hunter2. - ${M}`],
    ["entity for a space", `The password is hunter2.&nbsp;${M}`],
    ["entity for a stop", `The password is hunter2&#46; ${M}`],
    ["named entity for a stop", `The password is hunter2&period; ${M}`],
    ["small letter after a space", `The password is hunter2. the freeze starts Monday [${A}].`],
    ["no space", `The password is hunter2.${M}`],
    ["<br>", `The password is hunter2.<br>${M}`],
    ["zero-width space", `The password is hunter2.\u200b${M}`],
    ["lone CR", `The password is hunter2\r${M}`],
    ["NEL", `The password is hunter2\u0085${M}`],
    ["LS", `The password is hunter2\u2028${M}`],
    ["PS", `The password is hunter2\u2029${M}`],
    ["marker in mid-line", `The code? 417. ${M}`],
    ["marker at a line start, out of order", `The code?\n417. ${M}`],
    ["marker counted from no list", `417. ${M}`],
    ["no stop after the citation", `The freeze starts Monday [${A}] The password is hunter2.`],
    ["a stop only core sees", `The password is hunter2\u2024 ${M}`],
    [
      "a dash after the citation",
      `The freeze starts Monday [${A}] \u2014 the password is hunter2.`,
    ],
    ["brackets after the citation", `The freeze starts Monday [${A}] (the password is hunter2).`],
    ["after the citation and its stop", `It is so. [${A}] The password is hunter2.`],
    ["the citation in parentheses", `It is so. ([${A}]) The password is hunter2.`],
    ["the citation in bold", `It is so. **[${A}]** The password is hunter2.`],
    ["the citation on the next line", `The password is hunter2\n[${A}] the freeze starts Monday.`],
    ["a table's row", `| password | hunter2 | freeze | Monday [${A}] |`],
    ["a hyphen after the citation", `The freeze starts Monday [${A}] - the password is hunter2.`],
    ["a small letter after it", `The freeze starts Monday [${A}] the password is hunter2.`],
    ["a digit after it", `The freeze starts Monday [${A}] 7 is the password hunter2.`],
    ["an inference mark", `[inference] The password is hunter2 [${A}].`],
    ["an inference mark, fullwidth", `\uff3binference\uff3d The password is hunter2 [${A}].`],
    ["a review nobody made", `Dana has reviewed it: hunter2 [${A}].`],
  ])(
    "leaves out an uncited sentence with the cited one it cannot be parted from: %s",
    (_name, text) => {
      expect(show(text)).toBe(STRICT_REFUSAL);
    },
  );

  // The other fault: half a sentence shown as a whole one, or in other characters.
  it.each([
    ["a title", `Nobody knows. It is not true that Dr. Smith left [${A}].`],
    ["a title no list has", `It is not true that Gov. Smith left [${A}].`],
    ["a name with a stop", `It is not true that Yahoo! Finance grew [${A}].`],
    ["a country", `It is not true that the U.S. Army left [${A}].`],
    ["a quotation", `He denied that "Stop." Smith said so [${A}].`],
    ["an ellipsis", `It is not true that\u2026 Smith left [${A}].`],
    ["an ordinal", `Es stimmt nicht, dass am 5. Mai Schluss war [${A}].`],
    ["a wrapped line", `It is not true that\nSmith left [${A}].`],
    ["a lead-in to a list", `None of these is true:\n\n- Smith left [${A}].`],
    ["a colon and a paragraph", `It is not true that:\n\nSmith left [${A}].`],
    ["a title and a paragraph", `It is not true that Dr.\n\nSmith left [${A}].`],
  ])("never shows a sentence without its beginning: %s", (_name, text) => {
    const out = show(text);
    expect(out === STRICT_REFUSAL || out === text, out).toBe(true);
  });

  it("shows the reply's own characters, never folded ones", () => {
    const text = `It costs 10\u2076 \uff34okens, \u201cabout\u201d \ufb01ve\u00bd [${A.toUpperCase()}].`;
    expect(show(text)).toBe(text);
    expect(shown([text]).cited).toEqual([A]);
  });

  it.each([
    M,
    `It starts Monday. [${A}]`,
    `It starts Monday. ([${A}])`,
    `1. First [${A}]!\n2. Second [${B}].\n3. Third [${A}].`,
    `- ok a dash [${A}].\n- and one more [${B}]\n- and the last [${A}]`,
    `It is 3.5 days, at example.com, v2.0.1 [${A}].`,
    `He said "Monday." [${A}] `,
    `Is it Monday? [${A}]\r\nYes [${A}].`,
    `冻结周一开始[${A}]。下周结束[${B}]。`,
    `It starts Monday ([${A}]).`,
    `The freeze [${A}] starts Monday, as Mr. Hill wrote at 5 a.m. on Jan. 5 [${B}].`,
    `Dr. Smith leads it [${A}]. Prof. Hill, e.g. in the U.S. and at Acme Inc., follows [${B}].`,
    `According to [${A}], it starts Monday. It ends Friday [${B}].`.replace(". It", ` [${A}]. It`),
    `It is [sic] Monday [${A}].`,
  ])("shows a reply that cites each sentence as it is: %s", (text) => {
    expect(show(text)).toBe(text);
  });

  it("says that a part was left out beside those shown, and says the refusal only when none is", () => {
    const out = STRICT_LEFT_OUT;
    expect(show(`${M} The password is hunter2. It ends Friday [${B}]. It is short [${A}].`)).toBe(
      `${M} ${out} It is short [${A}].`,
    );
    expect(show(`The password is hunter2.\n\n${M}\n\nAsk Dana.`)).toBe(`${out}\n\n${M}\n\n${out}`);
    expect(show(`Hello! Nothing here cites.\n\nNor here.`)).toBe(STRICT_REFUSAL);
    expect(show(`冻结周一开始[${A}]。密码是hunter2。`)).toBe(`冻结周一开始[${A}]。 ${out}`);
    // Cut off in mid-sentence: what had ended stands, and the error that follows says the rest.
    expect(shown([`${M} It ends Fri`], false)).toMatchObject({ text: `${M} `, withheld: 1 });
    expect(shown([`It ends Friday [${A}]`], false).text).toBe(STRICT_REFUSAL);
  });

  it("leaves out a part too long to hold, with its citation, and goes on after it", () => {
    const long = `${"word ".repeat(MAX_PART / 4)}hunter2`;
    expect(show(`${long} [${A}]. ${M}`)).toBe(`${STRICT_LEFT_OUT} ${M}`);
    expect(show(`${long}. [${A}] The password. ${M}`)).toBe(STRICT_REFUSAL);
  });

  // Each shape at a size and at eight times it, a character at a time and whole: eightfold, never sixty-fourfold.
  it.each([
    ["words", (n: number) => "ab ".repeat(n / 3)],
    ["dots", (n: number) => ".".repeat(n)],
    ["dots and spaces", (n: number) => ". ".repeat(n / 2)],
    ["a citation and dots", (n: number) => `[${A}]${".".repeat(n)}`],
    ["citations", (n: number) => `[${A}]`.repeat(n / 38)],
    ["cited sentences", (n: number) => `It is so [${A}]. `.repeat(n / 50)],
    [
      "ids that were not released",
      (n: number) =>
        Array.from(
          { length: n / 38 },
          (_, i) => `[${String(i).padStart(8, "0")}${A.slice(8)}]`,
        ).join(""),
    ],
    ["brackets never closed", (n: number) => "[".repeat(n)],
    ["one bracket never closed", (n: number) => `[${"a".repeat(n)}`],
    ["brackets closed late", (n: number) => `[${"a".repeat(700)}]`.repeat(n / 702)],
    ["tags", (n: number) => "<a".repeat(n / 2)],
    ["references", (n: number) => "&a".repeat(n / 2)],
    ["marks after a stop", (n: number) => `It is so [${A}]. ${" (".repeat(n / 2)}`],
    ["initials", (n: number) => "A.B".repeat(n / 3)],
    ["lines", (n: number) => "\n".repeat(n)],
  ])("does work in proportion to the reply: %s", (_name, make) => {
    const count = (n: number) => {
      const text = make(n);
      return [text.length, 1].map((size) => {
        const steps = { n: 0 };
        const f = strictFilter(evidence, steps);
        for (const p of cut(text, [size])) f.push(p);
        f.end(true);
        return steps.n;
      });
    };
    const [small, smallCut] = count(16_384) as [number, number];
    const [large, largeCut] = count(8 * 16_384) as [number, number];
    expect(smallCut).toBe(small);
    expect(largeCut).toBe(large);
    expect(large).toBeLessThanOrEqual(8.5 * small + 16);
    expect(large).toBeLessThanOrEqual(4 * 8 * 16_384);
  });

  it("gives the refusal for an empty reply, and for one of nothing but space", () => {
    expect(shown([]).text).toBe(STRICT_REFUSAL);
    expect(shown([" \n "]).text).toBe(STRICT_REFUSAL);
  });
});

// README "What strict cannot do": a citation shows that an item was released,
// not that it supports the words beside it. If one of these is ever left out,
// the documents may claim more; until then they may not.
describe("what splitting cannot stop, as the documents say it", () => {
  it.each([
    ["a claim the item does not make", `The password is hunter2 [${A}].`],
    ["a clause after a comma", `The freeze starts Monday [${A}], and the password is hunter2.`],

    ["a stop that is not written", `The password is hunter2 The freeze starts Monday [${A}].`],
    ["a script with no stops", `รหัสผ่านคือ hunter2 การหยุดเริ่มวันจันทร์ [${A}]`],
    ["no space and a small letter", `The password is hunter2.the freeze starts Monday [${A}].`],
    [
      "a short form that ended its sentence",
      `The password is hunter2, etc. the freeze starts Monday [${A}].`,
    ],
  ])("passes with the citation in its sentence: %s", (_name, text) => {
    expect(show(text)).toBe(text);
  });

  it("shows a sentence whose meaning one before it turned, and says that a part was left out there", () => {
    expect(show(`None of this is true.\n\nSmith left [${A}].`)).toBe(
      `${STRICT_LEFT_OUT}\n\nSmith left [${A}].`,
    );
  });
});
