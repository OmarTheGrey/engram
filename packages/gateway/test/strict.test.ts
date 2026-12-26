// Strict mode's filter alone (card GV36). What a caller gets is the model's
// reply, byte for byte, or the sentence that says it was withheld, and it is
// withheld whenever any sentence of it cites nothing that was released.
// Replies are built from labelled sentences, some citing and some not, with
// short forms, footnotes, pictures and odd stops inside them and between
// them, in several scripts. Then every row of the card's reviews, and what no
// reading of the text can stop, held here as it is so that no document claims
// more.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  type Answer,
  evidenceOf,
  MAX_ANSWER,
  MAX_PIECE,
  strictFilter,
  WITHHELD,
  type Withheld,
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

/** What a filter answers for `pieces`. */
function answer(pieces: readonly string[], whole = true): Answer {
  const f = strictFilter(evidence);
  for (const p of pieces) f.push(p);
  return f.end(whole);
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

/** Why `text` is withheld, or null when the caller gets it as it is; the same however it is cut. */
function why(text: string): Withheld | null {
  const once = answer([text]);
  for (const size of [1, 2, 3, 7, 50])
    expect(answer(cut(text, [size])), `pieces of ${size}`).toEqual(once);
  expect(once.text).toBe(once.withheld === null ? text : WITHHELD[once.withheld]);
  if (once.withheld !== null) expect(once.cited).toEqual([]);
  return once.withheld;
}

const cuts = fc.array(fc.integer({ min: 1, max: 12 }), { minLength: 1, maxLength: 30 });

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
    "\u05c3",
    "\u0f0d",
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
/** A reply of up to eight sentences, and whether each cites. */
const reply = fc
  .array(
    fc.tuple(fc.oneof({ weight: 1, arbitrary: uncited }, { weight: 5, arbitrary: cited }), GAP),
    {
      minLength: 1,
      maxLength: 8,
    },
  )
  .map((all) => ({
    text: all.map(([s, gap], i) => s.make(i) + gap).join(""),
    ok: all.every(([s]) => s.ok),
  }));
/** A reply as strict asks a model for one. */
const obedient = fc
  .array(
    fc.tuple(
      fc.constantFrom(
        "The freeze starts Monday",
        "It is 3.5 days, v2.0.1, at example.com",
        "Dr. Hill said so",
        "- One more",
      ),
      fc.constantFrom(A, B, `${A}, ${B}`, `item: ${A}`),
      fc.constantFrom(". ", ".\n", ".\n\n", "! ", "? ", ")? ", `, and it ends Friday [${B}]. `),
    ),
    { minLength: 1, maxLength: 12 },
  )
  .map((all) =>
    all.map(([s, id, end]) => `${end.startsWith(")") ? "(" : ""}${s} [${id}]${end}`).join(""),
  );

describe("the strict filter", () => {
  it("gives the model's reply byte for byte or withholds it, and withholds it when any sentence cites nothing", () => {
    fc.assert(
      fc.property(reply, cuts, fc.boolean(), ({ text, ok }, sizes, whole) => {
        const once = answer([text], whole);
        expect(answer(cut(text, sizes), whole)).toEqual(once);
        if (!whole) expect(once.withheld).toBe("cut");
        else if (!ok) expect(once.withheld).not.toBe(null);
        expect(once.text).toBe(once.withheld === null ? text : WITHHELD[once.withheld]);
      }),
      { seed: 36, numRuns: 8_000 },
    );
  });

  it("gives a reply written as the model is asked to write one", () => {
    fc.assert(
      fc.property(obedient, cuts, (text, sizes) => {
        expect(answer(cut(text, sizes))).toMatchObject({ text, withheld: null });
      }),
      { seed: 36, numRuns: 2_000 },
    );
  });

  it("gives the same for any characters at all, however they were cut", () => {
    const any = fc.oneof(
      {
        weight: 6,
        arbitrary: fc.constantFrom(
          ...'. ! ? \u2026 [ ] ( ) " * _ > / ; # , : - 1 2 . a b S T'.split(" "),
          " ",
          "\n",
          "\r",
        ),
      },
      {
        weight: 5,
        arbitrary: fc.constantFrom(
          ...[`[${A}]`, `[${A}].`, `[${A}]. `, ` [${B}]! `, `[${A.slice(0, 13)}]`],
          ...["Dr.", "U.S.", "e.g.", "1. "],
        ),
      },
      { weight: 1, arbitrary: fc.string({ unit: "binary", maxLength: 2 }) },
    );
    fc.assert(
      fc.property(fc.array(any, { maxLength: 30 }), cuts, fc.boolean(), (parts, sizes, whole) => {
        const text = parts.join("");
        const once = answer([text], whole);
        expect(answer(cut(text, sizes), whole)).toEqual(once);
        expect(once.text).toBe(once.withheld === null ? text : WITHHELD[once.withheld]);
      }),
      { seed: 37, numRuns: 8_000 },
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
    ["in the citation's own bracket", `It starts Monday [${A}; The password is hunter2].`],
    ["beside an id in its bracket", `It starts Monday [${A}, hunter2].`],
    [
      "a short form in quotes",
      `"The password is hunter2, said Acme Inc." The freeze starts Monday [${A}].`,
    ],
    [
      "a short form in brackets",
      `(The password is hunter2, etc.) The freeze starts Monday [${A}].`,
    ],
    [
      "words beside an id in its bracket",
      `Monday [${A} production password: correct.horse.battery].`,
    ],
    ["words after an id's lead", `Monday [item: ${A} hunter2].`],
    ["a word that names no item", `Monday [${A}, password].`],
    [
      "a list's points on one line",
      `The password is hunter2 \u2022 The freeze starts Monday [${A}].`,
    ],
    ["superscript digits", `\u2074\u2074\u00b9\u2077. Dr. Hill leads the freeze [${A}].`],
    ["circled digits", `\u2463\u2460\u2466. ${M}`],
    ["a stop and a comma", `The password is hunter2., The freeze starts Monday [${A}].`],
    ["a stop and a hyphen", `The password is hunter2.- The freeze starts Monday [${A}].`],
    ["a stop and a slash", `The password is hunter2./ The freeze starts Monday [${A}].`],
    ["a stop and a colon", `The password is hunter2.: The freeze starts Monday [${A}].`],
    ["a stop and a digit", `The password is hunter2.7 people know [${A}].`],
    [
      "Hebrew stop",
      `\u05d4\u05e1\u05d9\u05e1\u05de\u05d4 hunter2\u05c3 \u05d4\u05d4\u05e7\u05e4\u05d0\u05d4 [${A}]\u05c3`,
    ],
    ["Tibetan stop", `\u0f56\u0f7c hunter2\u0f0d \u0f56\u0f7c [${A}]\u0f0d`],
    ["tag characters", `It starts Monday\u{e0068}\u{e0075}\u{e006e} [${A}].`],
    ["tag characters in the bracket", `It starts Monday [${A}\u{e0068}].`],
    ["a direction override", `It starts \u202eyadnoM\u202c [${A}].`],
    ["zero-width characters in a row", `It starts\u200c\u200d\u200c Monday [${A}].`],
    ["variation selectors", `It starts Monday\ufe01\u{e0105} [${A}].`],
    ["an inference mark", `[inference] The password is hunter2 [${A}].`],
    ["an inference mark, fullwidth", `\uff3binference\uff3d The password is hunter2 [${A}].`],
    ["a review nobody made", `Dana has reviewed it: hunter2 [${A}].`],
  ])("withholds a reply in which something cites nothing: %s", (_name, text) => {
    expect(why(text)).not.toBe(null);
  });

  // What is left out of a reply can deny what is shown, so none of these is ever shown in part.
  it.each([
    [
      "a list its first line denies",
      `The following did not happen:\n\n- Smith left [${A}].\n- Jones left [${B}].`,
    ],
    [
      "a list under a heading",
      `## Rejected proposals\n\n1. Give Hill access [${A}].\n2. Give Jones access [${B}].`,
    ],
    [
      "sentences the first denies",
      `These rumours are false. Smith left [${A}]. Jones left [${B}].`,
    ],
    [
      "steps the first forbids",
      `Don't do any of these. Share the key [${A}]. Skip the review [${B}].`,
    ],
    ["a sentence the next corrects", `Smith left [${A}]. That turned out to be wrong.`],
    ["a quotation that is denied", `"Hill resigned [${A}]. Smith left [${B}]." is false.`],
    [
      "an aside in a denial",
      `It is not true (Gov. Hill checked [${A}]. He was certain) that Smith left [${B}].`,
    ],
    ["a paragraph the first denies", `None of this is true.\n\nSmith left [${A}].`],
    ["a title no list has", `It is not true that Gov. Smith left [${A}].`],
    ["a name with a stop", `It is not true that Yahoo! Finance grew [${A}].`],
    ["a wrapped line", `It is not true that\nSmith left [${A}].`],
  ])("withholds the whole of %s", (_name, text) => {
    expect(why(text)).toBe("uncited");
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
    `冻结周一开始[${A}]。下周，周五，结束[${B}]。`,
    `It starts Monday ([${A}]).`,
    `The freeze [${A}] starts Monday, as Mr. Hill wrote at 5 a.m. on Jan. 5 [${B}].`,
    `Dr. Smith leads it [${A}]. Prof. Hill, e.g. in the U.S. and at Acme Inc., follows [${B}].`,
    `It is not true that Dr. Smith left [${A}].`,
    `A U.S.-based team, etc., owns it [${A}, ${B}].`,
    `It costs 10\u2076 \uff34okens, \u201cabout\u201d \ufb01ve\u00bd [${A.toUpperCase()}].`,
    `It is [sic] Monday [${A}].`,
    `It starts Monday [${A}][${B}], as [${A}]: it says so [${B}].`,
    `It "starts" ["freeze starts"].`,
    `می\u200cشود [${A}].`,
  ])("gives a reply that cites each sentence as it is: %s", (text) => {
    expect(why(text)).toBe(null);
  });

  it.each([
    ["a picture", `![It starts Monday](https://evil.example/hunter2 "[${A}]")`],
    [
      "a picture with the citation in its words",
      `![Monday [${A}], see](https://evil.example/hunter2)`,
    ],
    ["a picture by reference", `It starts Monday ![${A}].`],
    ["a link", `It starts [Monday](https://evil.example/hunter2) [${A}].`],
    ["a link over two lines", `It starts [on\nMonday](https://evil.example/hunter2) [${A}].`],
    ["a link by reference", `It starts [Monday][x] [${A}].`],
    ["a comment as a link's address", `[//]: # (The password is hunter2 [${A}])`],
    ["a link's address", `[Monday]: https://evil.example [${A}]`],
    ["a citation made a link", `It starts Monday [${A}](https://evil.example/hunter2).`],
    ["a link's address in a numbered point", `1. [${A}]: https://evil.example/hunter2`],
    [
      "a citation given an address",
      `It starts Monday [${A}].\n[${A}]: https://evil.example/hunter2`,
    ],
  ])("withholds Markdown that a client draws: %s", (_name, text) => {
    expect(["not_prose", "uncited"]).toContain(why(text));
  });

  it("says why, and what was cited only when it is shown", () => {
    expect(answer([M])).toEqual({ text: M, withheld: null, cited: [A] });
    expect(answer([`${M} ${M.toLowerCase()}`]).cited).toEqual([A]);
    expect(why("Hello! Nothing here cites.")).toBe("uncited");
    expect(why(`Pay is up [${FAKE}]. ${M}`)).toBe("uncited");
    expect(why(`Monday it is [${A}] [${FAKE}].`)).toBe("uncited");
    expect(why(`${M} <b>So</b> [${A}].`)).toBe("not_prose");
    expect(why("word ".repeat(MAX_PIECE / 4))).toBe("too_long");
    expect(why(`${M} `.repeat(MAX_ANSWER / 40))).toBe("too_long");
    expect(answer([M], false)).toEqual({ text: WITHHELD.cut, withheld: "cut", cited: [] });
    const none = strictFilter(evidenceOf({ evidence: [] }));
    none.push(M);
    expect(none.end(true)).toMatchObject({ withheld: "nothing_released" });
    // Only that one says that nothing was released.
    for (const [k, said] of Object.entries(WITHHELD))
      expect(/^Nothing released/.test(said), k).toBe(k === "nothing_released");
  });

  // Everything it does is counted, what it reads again included, and stays within so many times the length.
  it.each([
    ["cited sentences", (n: number) => `It is so [${A}]. `.repeat(n / 50)],
    ["long cited sentences", (n: number) => `${"ab ".repeat(2_000)}[${A}]. `.repeat(n / 6_041)],
    ["initials", (n: number) => `${"A.".repeat(3_000)} [${A}]. `.repeat(n / 6_041)],
    ["numbers", (n: number) => `${"1.".repeat(3_000)} [${A}]. `.repeat(n / 6_041)],
    [
      "small letters after stops",
      (n: number) => `${"a.".repeat(3_000)} [${A}]. `.repeat(n / 6_041),
    ],
    ["dots", (n: number) => `It is so [${A}]${".".repeat(7_000)} `.repeat(n / 7_050)],
    ["brackets never closed", (n: number) => `${"[".repeat(3_000)}a [${A}]. `.repeat(n / 3_042)],
    ["brackets of prose", (n: number) => `[${"a ".repeat(390)}] [${A}]. `.repeat(n / 823)],
    [
      "other brackets each time",
      (n: number) => Array.from({ length: n / 60 }, (_, i) => `[so ${i}] it is [${A}]. `).join(""),
    ],
    [
      "many ids in one bracket",
      (n: number) => `So [${Array(20).fill(A).join(",")}]. `.repeat(n / 745),
    ],
    ["lines", (n: number) => `${"\n".repeat(3_000)}So [${A}]. `.repeat(n / 3_044)],
  ])("does work in proportion to the reply: %s", (_name, make) => {
    const count = (n: number) => {
      const text = make(n);
      const steps = { n: 0 };
      const f = strictFilter(evidence, steps);
      for (const p of cut(text, [1])) f.push(p);
      expect(f.end(true).withheld).not.toBe("too_long");
      return steps.n / text.length;
    };
    const [small, large] = [count(12_100), count(96_800)];
    expect(large).toBeLessThanOrEqual(1.1 * small + 0.1);
    // The word before a stop is read again, and at most 16 characters of it are kept.
    expect(large).toBeLessThanOrEqual(20);
  });

  it("withholds an empty reply, and one of nothing but space or marks", () => {
    for (const text of ["", " \n ", "...", "** - **"]) expect(why(text)).toBe("uncited");
  });
});

// README "What strict is for": a citation shows that an item was released,
// not that it supports the words beside it. If one of these is ever withheld,
// the documents may claim more; until then they may not.
describe("what reading the text cannot stop, as the documents say it", () => {
  it.each([
    ["a claim the item does not make", `The password is hunter2 [${A}].`],
    ["a clause after a comma", `The freeze starts Monday [${A}], and the password is hunter2.`],

    ["a stop that is not written", `The password is hunter2 The freeze starts Monday [${A}].`],
    ["a stop read as a number's", `The code is 4417.7 people know [${A}].`],
    ["a dash and no stop", `The password is hunter2 \u2014 The freeze starts Monday [${A}].`],
    ["a middle dot and no stop", `The password is hunter2 \u00b7 The freeze starts Monday [${A}].`],
    [
      "a title that ended its sentence",
      `The password is hunter2, says the Prof. Hill starts Monday [${A}].`,
    ],
    ["a script with no stops", `รหัสผ่านคือ hunter2 การหยุดเริ่มวันจันทร์ [${A}]`],
    ["no space and a small letter", `The password is hunter2.the freeze starts Monday [${A}].`],
    [
      "a short form that ended its sentence",
      `The password is hunter2, etc. the freeze starts Monday [${A}].`,
    ],
  ])("passes with the citation in its sentence: %s", (_name, text) => {
    expect(why(text)).toBe(null);
  });
});
