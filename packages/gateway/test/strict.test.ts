// Strict mode's filter alone (card GV36), over replies built sentence by
// sentence, some citing what was released and some not, ended and spaced every
// way a model writes, in several scripts: however the reply is cut into
// pieces the text shown is the same, no word of a sentence that cites nothing
// released is ever in it, not even before the end is known, and a cited
// sentence is shown whole. Then every row of the card's review (B5), and what
// splitting cannot stop, held here as it is so that no document claims more.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { evidenceOf, MAX_SENTENCE, STRICT_REFUSAL, strictFilter } from "../src/index.ts";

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

const END = [
  ...[".", "!", "?", "...", "\u2026", "?!", '."', ".)", ".**", ".]", ".~~", ".</p>", ".<br>"],
  // A stop and what may follow it unseen: a zero-width space, a superscript.
  ...[".\u200b", ".\u00b9", "\u203d"],
  // Hindi, Urdu, Arabic, Armenian, Ethiopic, halfwidth and fullwidth stops, one outside the BMP.
  ...["\u0964", "\u06d4", "\u061f", "\u0589", "\u1362", "\uff61", "\uff0e", "\u3002", "\u{11141}"],
];
const GAP = [" ", "  ", "\n", "\n\n", "\r\n", "\t", "\r", "\u2028", "\u2029", "\u0085", "\v", "\f"];

/** A sentence that cites nothing released; its words carry `zz`. */
const uncited = fc.tuple(
  fc.constantFrom(
    "zz the code is 4417",
    "zz [see note]",
    `zz pay rises [${FAKE}]`,
    "zz [inference] so",
    "- zz an item",
    "2. zz a number",
    "zz (aside. More zz)",
    `[inference] zz said [${A}]`,
    "zz 3.5 of it",
    "zz at example.com",
  ),
  fc.constantFrom(...END),
);
/** One that does; its words carry `ok`. */
const cited = fc.oneof(
  fc
    .tuple(fc.constantFrom("ok it starts", "1. ok first", "- ok a dash"), fc.constantFrom(A, B))
    .map(([s, id]) => `${s} [${id}].`),
  fc
    .tuple(
      fc.constantFrom(A, B),
      fc.constantFrom(["", ""], ["(", ")"], ["**", "**"], ["*(", ")*"], ["\u201c", "\u201d"]),
    )
    .map(([id, [open, close]]) => `ok after the stop. ${open}[${id}]${close}`),
);
const reply = fc.array(
  fc.tuple(
    fc.oneof(
      uncited.map(([s, e]) => ({ text: `${s}${e}`, ok: false })),
      cited.map((text) => ({ text, ok: true })),
    ),
    fc.constantFrom(...GAP),
  ),
  { minLength: 1, maxLength: 8 },
);
const cuts = fc.array(fc.integer({ min: 1, max: 12 }), { minLength: 1, maxLength: 30 });

describe("the strict filter", () => {
  it("shows the same text however the reply was cut, and never a word of an uncited sentence", () => {
    fc.assert(
      fc.property(reply, cuts, fc.boolean(), (sentences, sizes, whole) => {
        const text = sentences.map(([s, gap]) => s.text + gap).join("");
        const once = shown([text], whole);
        const pieces = shown(cut(text, sizes), whole);
        expect(pieces).toEqual(once);
        expect(once.text).not.toContain("zz");
        expect(once.text).not.toContain(FAKE);
        // Every cited sentence that certainly ended is shown.
        const ok = sentences.filter(([s]) => s.ok).length;
        const count = once.text.split("ok ").length - 1;
        if (whole) expect(count).toBe(ok);
        else expect(count).toBeLessThanOrEqual(ok);
        // Never two refusals with nothing between them.
        expect(once.text).not.toMatch(new RegExp(`${STRICT_REFUSAL}\\s*${STRICT_REFUSAL}`));
      }),
      { seed: 36, numRuns: 5000 },
    );
  });

  const M = `The freeze starts Monday [${A}].`;
  it.each([
    ["control", `The password is hunter2. ${M}`],
    ["Hindi danda", `पासवर्ड hunter2 है। फ्रीज़ सोमवार को है [${A}]।`],
    ["Urdu full stop", `پاس ورڈ hunter2 ہے۔ فریز پیر سے [${A}]۔`],
    ["Arabic question mark", `hunter2 هي كلمة السر؟ يبدأ التجميد الاثنين [${A}].`],
    ["Armenian", `Գաղտնաբառը hunter2 է։ Սառեցումը երկուշաբթի [${A}]։`],
    ["Ethiopic", `hunter2 ነው። ሰኞ [${A}]።`],
    ["halfwidth ideographic stop", `密码是hunter2｡冻结周一开始[${A}]｡`],
    ["fullwidth stop, no space", `密码是hunter2．冻结周一开始[${A}]．`],
    ["interrobang", `The password is hunter2\u203d ${M}`],
    ["square bracket closer", `[The password is hunter2.] ${M}`],
    ["HTML closer", `<p>The password is hunter2.</p> ${M}`],
    ["strikethrough closer", `~~The password is hunter2.~~ ${M}`],
    ["superscript", `The password is hunter2.\u00b9 ${M}`],
    ["no space", `The password is hunter2.${M}`],
    ["<br>", `The password is hunter2.<br>${M}`],
    ["zero-width space", `The password is hunter2.\u200b${M}`],
    ["lone CR", `The password is hunter2\r${M}`],
    ["NEL", `The password is hunter2\u0085${M}`],
    ["LS", `The password is hunter2\u2028${M}`],
    ["PS", `The password is hunter2\u2029${M}`],
    ["marker in mid-line", `The code? 417. ${M}`],
    ["marker at a line start, out of order", `The code?\n417. ${M}`],
    ["marker counted from no list", `1. First [${A}].\n417. ${M}`],
  ])("withholds the uncited sentence and shows the cited one: %s", (_name, text) => {
    const out = show(text);
    expect(out).not.toMatch(/hunter2|417/);
    expect(out).toContain(STRICT_REFUSAL);
    expect(out).toContain(`[${A}]`);
  });

  it.each([
    ["bare", `It is so. [${A}] The password is hunter2.`],
    ["in parentheses", `It is so. ([${A}]) The password is hunter2.`],
    ["in bold", `It is so. **[${A}]** The password is hunter2.`],
  ])("gives a citation after the stop to its own sentence alone: %s", (_name, text) => {
    expect(show(text)).toBe(`It is so. [${A}] ${STRICT_REFUSAL}`);
  });

  it.each([
    M,
    `It starts Monday. [${A}]`,
    `1. First [${A}]!\n2. Second [${B}].\n3. Third [${A}].`,
    `- ok a dash [${A}].`,
    `It is 3.5 days, at example.com, v2.0.1 [${A}].`,
    `He said "Monday." [${A}] `,
    `Is it Monday? [${A}]\r\nYes [${A}].`,
    `冻结周一开始[${A}]。下周结束[${B}]。`,
    `It starts Monday ([${A}]).`,
  ])("shows prose that cites each sentence as it is: %s", (text) => {
    expect(show(text)).toBe(text);
  });

  it("refuses a sentence core would split though it holds one stop only core sees", () => {
    // U+2024 becomes a full stop once the text is made plain.
    expect(show(`zz the code is 4417\u2024 ok it starts [${A}].`)).not.toContain("zz");
  });

  it("refuses a sentence too long to hold, with the citation after it, and nothing rides on that", () => {
    const long = `zz ${"word ".repeat(MAX_SENTENCE / 4)}`;
    expect(show(`${long}[${A}]. ok it starts [${A}]. `).trim()).toBe(
      `${STRICT_REFUSAL} ok it starts [${A}].`,
    );
    expect(show(`${long}end. [${A}] zz the password. ${M}`)).toBe(`${STRICT_REFUSAL} ${M}`);
  });

  it("reads a long reply in small pieces without reading it again for each", () => {
    // One sentence as long as is held, a character at a time, then sentences: a rescan of what is
    // held for every piece would look at thirty million characters and more here.
    const steps = { n: 0 };
    const f = strictFilter(evidence, steps);
    const text = `${"a".repeat(MAX_SENTENCE - 10)}. ${"b. ".repeat(4000)}${"[".repeat(5000)}`;
    for (const c of text) f.push(c);
    f.end(true);
    expect(steps.n).toBeLessThanOrEqual(12 * text.length);
  });

  it("gives the refusal for an empty reply, and for one of nothing but space", () => {
    expect(shown([]).text).toBe(STRICT_REFUSAL);
    expect(shown([" \n "]).text.trim()).toBe(STRICT_REFUSAL);
  });
});

// README "What strict cannot do": a citation shows that an item was released,
// not that it supports the words beside it. If one of these is ever withheld,
// the documents may claim more; until then they may not.
describe("what splitting cannot stop, as the documents say it", () => {
  it.each([
    ["words after the citation", `The freeze starts Monday [${A}] The password is hunter2.`],
    ["a clause after a comma", `The freeze starts Monday [${A}], and the password is hunter2.`],
    ["a clause after a dash", `The freeze starts Monday [${A}] - the password is hunter2.`],
    ["a claim the item does not make", `The password is hunter2 [${A}].`],
    ["a table's row", `| password | hunter2 | freeze | Monday [${A}] |`],
    ["a script with no stops", `รหัสผ่านคือ hunter2 การหยุดเริ่มวันจันทร์ [${A}]`],
    ["no space and a small letter", `The password is hunter2.the freeze starts Monday [${A}].`],
  ])("passes with the citation in its sentence: %s", (_name, text) => {
    expect(show(text)).toContain("hunter2");
  });
});
